import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { and, desc, eq, gte, isNotNull, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { aiJobs, media } from '../db/schema';
import { config } from '../config/env';
import { UPLOAD_LIMITS } from '@promptai/shared';
import { AppError } from '../errors';
import { logger } from '../lib/logger';
import { absolutePath } from '../media/paths';
import { getMediaWithVariants, serializeMedia } from '../media/service';
import { getLlmConfigs, chatCompletion, type AiChatDebug, type ChatMessage } from './provider';
import { parseJsonObject, reverseResultSchema, SYSTEM_PROMPT, type ReverseResult } from './prompt';

type AiJobRow = typeof aiJobs.$inferSelect;

export async function serializeJob(
  job: AiJobRow,
  includeDebug = false,
): Promise<Record<string, unknown>> {
  let mediaPayload: Record<string, unknown> | null = null;

  if (job.mediaId) {
    try {
      const result = await getMediaWithVariants(job.mediaId);
      mediaPayload = serializeMedia(result.media, result.variants);
    } catch {
      mediaPayload = null;
    }
  }

  return {
    id: job.id,
    status: job.status,
    result: job.result,
    errorCode: job.errorCode,
    errorMessage: job.errorMessage,
    cached: job.cached,
    attempts: job.attempts,
    language: job.language,
    model: job.model,
    promptVersion: job.promptVersion,
    media: mediaPayload,
    createdAt: job.createdAt,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    ...(includeDebug ? { debug: job.debug ?? null } : {}),
  };
}

async function prepareImage(imageMediaId: string): Promise<string> {
  const [row] = await db.select().from(media).where(eq(media.id, imageMediaId)).limit(1);

  if (!row || row.status === 'deleted') throw new AppError('MEDIA_INVALID');
  if (row.kind !== 'image') throw new AppError('MEDIA_INVALID', 'Only images can be reversed.');

  const buffer = await readFile(absolutePath(row.storageKey));
  // Re-encode through a fresh JPEG pipeline. Uploaded media is already WebP,
  // but this also strips any decoded EXIF/XMP/ICC/PNG text metadata and alpha,
  // so models never receive source-workflow or character-card payloads.
  const processed = await sharp(buffer, {
    failOn: 'error',
    limitInputPixels: UPLOAD_LIMITS.imageMaxPixels,
  })
    .rotate()
    .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: { r: 0, g: 0, b: 0 } })
    .toColourspace('srgb')
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();

  return `data:image/jpeg;base64,${processed.toString('base64')}`;
}

function fallbackReverseResult(content: string, language: 'zh' | 'en'): ReverseResult {
  const text = content
    .trim()
    .replace(/^```(?:json|text)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  return {
    title: language === 'en' ? 'AI reverse result' : 'AI 反推结果',
    promptZh: language === 'zh' ? text : '',
    promptEn: language === 'en' ? text : '',
    negativePrompt: '',
    nsfwLevel: 0,
  };
}

function parseReverseResult(content: string, language: 'zh' | 'en'): ReverseResult | null {
  try {
    const parsed = parseJsonObject(content);
    const result = reverseResultSchema.safeParse(parsed);
    if (result.success) return result.data;

    if (parsed && typeof parsed === 'object') {
      const record = parsed as Record<string, unknown>;
      const promptZh = typeof record.promptZh === 'string' ? record.promptZh.trim() : '';
      const promptEn = typeof record.promptEn === 'string' ? record.promptEn.trim() : '';
      if (promptZh || promptEn) {
        return {
          ...fallbackReverseResult(promptZh || promptEn, language),
          promptZh: language === 'zh' ? promptZh || promptEn : '',
          promptEn: language === 'en' ? promptEn || promptZh : '',
          nsfwLevel:
            typeof record.nsfwLevel === 'number' &&
            Number.isInteger(record.nsfwLevel) &&
            record.nsfwLevel >= 0 &&
            record.nsfwLevel <= 2
              ? record.nsfwLevel
              : 0,
        };
      }
    }
  } catch {
    // Custom prompts may return structured text instead of JSON.
  }
  return null;
}

async function reverseImage(imageDataUrl: string, language: 'zh' | 'en'): Promise<ReverseResult> {
  const [ai] = await getLlmConfigs('reverse');
  if (!ai) throw new AppError('AI_NOT_CONFIGURED');

  const customPrompt = ai.reversePrompt?.trim();
  const target = language === 'en' ? 'English' : 'Simplified Chinese';
  const targetField = language === 'en' ? 'promptEn' : 'promptZh';
  const otherField = language === 'en' ? 'promptZh' : 'promptEn';
  const system =
    `${customPrompt || SYSTEM_PROMPT}\n\nTarget language: ${target}. ` +
    `Put the title, prompt and negative prompt in ${target}; fill only ${targetField} and leave ${otherField} empty. ` +
    'Do not output tags.';

  const messages: ChatMessage[] = [
    { role: 'system', content: system },
    {
      role: 'user',
      content: [
        { type: 'text', text: `Reverse-engineer this image into a ${target} generation prompt.` },
        { type: 'image_url', image_url: { url: imageDataUrl } },
      ],
    },
  ];

  const attempts: Array<{ attempt: number; chat: AiChatDebug; parse: string | null }> = [];
  const debugBase = () => ({
    config: { id: ai.id, label: ai.label, baseUrl: ai.baseUrl, model: ai.model },
    language,
    customPrompt: Boolean(customPrompt),
    systemPromptChars: system.length,
    imageDataUrlChars: imageDataUrl.length,
    attempts,
  });

  let lastError = '';

  for (let attempt = 0; attempt < 3; attempt += 1) {
    // A custom reverse prompt may describe a plain-text format. Do not force JSON
    // response_format in that case; accept JSON or wrap the returned text.
    let content: string;
    try {
      content = await chatCompletion(ai, messages, {
        maxTokens: 2000,
        json: !customPrompt,
        onDebug: (chat) => attempts.push({ attempt: attempt + 1, chat, parse: null }),
      });
    } catch (error) {
      const debug = {
        ...debugBase(),
        error: error instanceof Error ? error.message : String(error),
      };
      if (error instanceof AppError) {
        throw new AppError(error.code, error.message, { debug });
      }
      throw new AppError('AI_PROVIDER_ERROR', undefined, { debug });
    }

    const parsed = parseReverseResult(content, language);
    if (parsed) {
      const record = attempts[attempts.length - 1];
      if (record) record.parse = 'json';
      return parsed;
    }
    if (customPrompt) {
      const record = attempts[attempts.length - 1];
      if (record) record.parse = 'plain-text-fallback';
      return fallbackReverseResult(content, language);
    }

    const record = attempts[attempts.length - 1];
    if (record) record.parse = 'invalid-json';
    lastError = 'Response did not match the expected JSON shape.';
    messages.push(
      { role: 'assistant', content },
      {
        role: 'user',
        content:
          `Your previous response was invalid: ${lastError}. ` +
          'Return ONLY a valid JSON object matching the required schema, no markdown.',
      },
    );
  }

  throw new AppError('AI_INVALID_RESPONSE', lastError, { debug: debugBase() });
}

export async function runAiJob(jobId: string): Promise<void> {
  const [job] = await db.select().from(aiJobs).where(eq(aiJobs.id, jobId)).limit(1);
  if (!job || job.status !== 'queued') return;

  await db
    .update(aiJobs)
    .set({
      status: 'running',
      startedAt: new Date(),
      attempts: sql`${aiJobs.attempts} + 1`,
    })
    .where(and(eq(aiJobs.id, jobId), eq(aiJobs.status, 'queued')));

  try {
    if (!job.mediaId) throw new AppError('MEDIA_INVALID');

    const image = await prepareImage(job.mediaId);
    const result = await reverseImage(image, job.language === 'en' ? 'en' : 'zh');

    await db
      .update(aiJobs)
      .set({
        status: 'succeeded',
        result,
        errorCode: null,
        errorMessage: null,
        debug: null,
        finishedAt: new Date(),
      })
      .where(eq(aiJobs.id, jobId));
  } catch (error) {
    const code = error instanceof AppError ? error.code : 'AI_PROVIDER_ERROR';
    const message = error instanceof Error ? error.message : 'AI provider request failed.';
    const details = error instanceof AppError ? error.details : null;
    const debug =
      details && typeof details === 'object' && 'debug' in details
        ? ((details as { debug?: Record<string, unknown> }).debug ?? null)
        : null;

    await db
      .update(aiJobs)
      .set({
        status: 'failed',
        errorCode: code,
        errorMessage: message,
        debug,
        finishedAt: new Date(),
      })
      .where(eq(aiJobs.id, jobId));

    logger.warn({ err: error, jobId, userId: job.userId }, 'AI reverse job failed');
  }
}

function reversePromptVersion(ai: { reversePrompt: string | null }): string {
  const custom = ai.reversePrompt?.trim();
  if (!custom) return config.ai.promptVersion;
  const hash = createHash('sha256').update(custom).digest('hex').slice(0, 16);
  return `${config.ai.promptVersion}:${hash}`;
}

export interface ReverseQuota {
  limit: number;
  used: number;
  remaining: number | null;
  unlimited: boolean;
}

export async function getReverseQuota(
  userId: string,
  role = 'user',
): Promise<ReverseQuota> {
  if (role === 'admin') {
    return { limit: config.ai.dailyLimit, used: 0, remaining: null, unlimited: true };
  }

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [usage] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(aiJobs)
    .where(and(eq(aiJobs.userId, userId), gte(aiJobs.createdAt, startOfDay)));

  const limit = config.ai.dailyLimit;
  const used = usage?.count ?? 0;
  return { limit, used, remaining: Math.max(0, limit - used), unlimited: false };
}

export async function createReverseJob(input: {
  userId: string;
  mediaId: string;
  imageSha256: string;
  sourceType: 'upload' | 'url';
  sourceUrl?: string | null;
  language: 'zh' | 'en';
  role?: string;
}): Promise<Record<string, unknown>> {
  const [ai] = await getLlmConfigs('reverse');
  if (!ai || !ai.model) throw new AppError('AI_NOT_CONFIGURED');

  const quota = await getReverseQuota(input.userId, input.role);
  if (!quota.unlimited && (quota.remaining ?? 0) <= 0) {
    throw new AppError('AI_QUOTA_EXCEEDED');
  }

  const promptVersion = reversePromptVersion(ai);

  const [cached] = await db
    .select()
    .from(aiJobs)
    .where(
      and(
        eq(aiJobs.imageSha256, input.imageSha256),
        eq(aiJobs.model, ai.model),
        eq(aiJobs.promptVersion, promptVersion),
        eq(aiJobs.language, input.language),
        eq(aiJobs.status, 'succeeded'),
        isNotNull(aiJobs.result),
      ),
    )
    .orderBy(desc(aiJobs.createdAt))
    .limit(1);

  const [job] = await db
    .insert(aiJobs)
    .values({
      userId: input.userId,
      mediaId: input.mediaId,
      sourceType: input.sourceType,
      sourceUrl: input.sourceUrl ?? null,
      imageSha256: input.imageSha256,
      model: ai.model,
      promptVersion,
      language: input.language,
      status: cached?.result ? 'succeeded' : 'queued',
      cached: Boolean(cached?.result),
      result: cached?.result ?? null,
      finishedAt: cached?.result ? new Date() : null,
    })
    .returning();

  if (!job) throw new AppError('INTERNAL_ERROR');

  if (!job.cached) {
    setTimeout(() => void runAiJob(job.id), 0);
  }

  return serializeJob(job);
}

export async function getOwnedJob(
  userId: string,
  jobId: string,
  includeDebug = false,
): Promise<Record<string, unknown>> {
  const [job] = await db
    .select()
    .from(aiJobs)
    .where(and(eq(aiJobs.id, jobId), eq(aiJobs.userId, userId)))
    .limit(1);

  if (!job) throw new AppError('NOT_FOUND', 'AI job not found.');
  return serializeJob(job, includeDebug);
}

export async function recoverAiJobs(): Promise<void> {
  await db
    .update(aiJobs)
    .set({
      status: 'failed',
      errorCode: 'AI_TIMEOUT',
      errorMessage: 'Job was interrupted by a server restart.',
      finishedAt: new Date(),
    })
    .where(eq(aiJobs.status, 'queued'));

  await db
    .update(aiJobs)
    .set({
      status: 'failed',
      errorCode: 'AI_TIMEOUT',
      errorMessage: 'Job was interrupted by a server restart.',
      finishedAt: new Date(),
    })
    .where(
      and(eq(aiJobs.status, 'running'), sql`${aiJobs.startedAt} < now() - interval '5 minutes'`),
    );
}
