import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { eq, and, isNull } from 'drizzle-orm';
import { config } from '../src/config/env';
import { db, closeDb } from '../src/db/client';
import { prompts, users } from '../src/db/schema';
import { createUser, findUserByEmail } from '../src/auth/service';
import { hashPassword } from '../src/auth/passwords';
import { createMediaFromBuffer } from '../src/media/service';
import { ensureDirs } from '../src/lib/fs';
import { createPrompt, adminPublishPrompt, type Actor } from '../src/prompts/service';

interface ImportItem {
  id: string;
  title?: string;
  image?: string;
  thumb?: string;
  width?: number;
  height?: number;
  prompt?: string;
  tags?: string[];
  post?: string;
}

interface ValidItem extends ImportItem {
  id: string;
  title: string;
  prompt: string;
  tags: string[];
  nsfwLevel: number;
  imageFile: string;
  promptZh: string | null;
  promptEn: string | null;
  externalRef: string;
}

const args = process.argv.slice(2);
const execute = args.includes('--execute');
const skipInvalid = args.includes('--skip-invalid');
const limitArg = args.find((arg) => arg.startsWith('--limit='));
const limit = limitArg ? Number(limitArg.split('=')[1]) : undefined;
const projectRoot = path.resolve(config.workspaceRoot, '..');
const listFile = path.join(projectRoot, 'Import/prompt_list.js');
const imageDir = path.join(projectRoot, 'Import/origin/_imported');
const curatorEmail = 'curator@prompt-ai.art';

function log(message: string): void {
  process.stdout.write(`${message}\n`);
}

function parseList(): ImportItem[] {
  const source = readFileSync(listFile, 'utf8');
  const value = vm.runInNewContext(`${source}\nlist;`, Object.create(null)) as unknown;
  if (!Array.isArray(value)) throw new Error('prompt_list.js does not expose an array');
  return value as ImportItem[];
}

function imageMap(): Map<string, string> {
  const files = readdirSync(imageDir);
  const map = new Map<string, string>();
  for (const file of files) {
    const extension = path.extname(file).toLowerCase();
    if (!['.jpg', '.jpeg', '.png', '.webp'].includes(extension)) continue;
    map.set(path.parse(file).name, file);
  }
  return map;
}

function normalize(
  item: ImportItem,
  files: Map<string, string>,
): { valid?: ValidItem; error?: string } {
  const id = String(item.id ?? '').trim();
  if (!id) return { error: 'missing id' };
  const prompt = String(item.prompt ?? '').trim();
  if (!prompt) return { error: 'prompt is empty' };

  const imageFile = files.get(id);
  if (!imageFile) return { error: 'image file missing' };

  const tags = Array.isArray(item.tags)
    ? [...new Set(item.tags.map((tag) => String(tag).trim()).filter(Boolean))].slice(0, 10)
    : [];
  const hasChinese = /[\u4e00-\u9fff]/.test(prompt);
  return {
    valid: {
      ...item,
      id,
      title: String(item.title ?? '').trim() || `Prompt ${id}`,
      prompt,
      tags,
      nsfwLevel: tags.some((tag) => tag.toLowerCase() === 'nsfw') ? 2 : 0,
      imageFile,
      promptZh: hasChinese ? prompt : null,
      promptEn: hasChinese ? null : prompt,
      externalRef: `ext:import-${id}`,
    },
  };
}

async function getCurator(): Promise<typeof users.$inferSelect> {
  const existing = await findUserByEmail(curatorEmail);
  if (existing) return existing;

  return createUser({
    username: 'curator',
    email: curatorEmail,
    passwordHash: await hashPassword(randomBytes(24).toString('hex')),
    nickname: 'Prompt-AI.ART',
    locale: 'zh-CN',
    role: 'user',
    emailVerifiedAt: new Date(),
  });
}

async function getAdmin(): Promise<typeof users.$inferSelect> {
  const [admin] = await db
    .select()
    .from(users)
    .where(and(eq(users.role, 'admin'), isNull(users.deletedAt)))
    .limit(1);
  if (!admin) throw new Error('No active admin user found');
  return admin;
}

async function main(): Promise<void> {
  await ensureDirs([config.uploadDir]);
  const items = parseList();
  const files = imageMap();
  const valid: ValidItem[] = [];
  const invalid: Array<{ id: string; reason: string }> = [];
  const seen = new Set<string>();

  for (const item of items) {
    const id = String(item.id ?? '').trim();
    if (seen.has(id)) {
      invalid.push({ id, reason: 'duplicate id' });
      continue;
    }
    seen.add(id);
    const result = normalize(item, files);
    if (result.valid) valid.push(result.valid);
    else invalid.push({ id: id || '(empty)', reason: result.error ?? 'invalid' });
  }

  const selected = limit ? valid.slice(0, limit) : valid;
  const nsfw = selected.filter((item) => item.nsfwLevel > 0).length;
  const existing = [] as Array<{ id: string; state: string }>;

  for (const item of selected) {
    const [row] = await db
      .select()
      .from(prompts)
      .where(eq(prompts.externalRef, item.externalRef))
      .limit(1);
    if (row) {
      const isPublic =
        row.visibility === 'public' &&
        row.reviewStatus === 'approved' &&
        row.reviewedHash === row.contentHash &&
        !row.blockedAt &&
        !row.deletedAt;
      existing.push({ id: item.id, state: isPublic ? 'public' : 'needs-publish' });
    }
  }

  log(`source: ${path.relative(projectRoot, listFile)}`);
  log(`images: ${path.relative(projectRoot, imageDir)}`);
  log(
    `items=${items.length} valid=${valid.length} invalid=${invalid.length} selected=${selected.length}`,
  );
  log(`nsfw=${nsfw} sfw=${selected.length - nsfw} alreadyImported=${existing.length}`);
  log(
    `unmatched image files: ${
      readdirSync(imageDir).filter((file) => {
        const extension = path.extname(file).toLowerCase();
        return (
          ['.jpg', '.jpeg', '.png', '.webp'].includes(extension) && !seen.has(path.parse(file).name)
        );
      }).length
    }`,
  );

  if (invalid.length > 0) {
    log('invalid rows:');
    for (const item of invalid) log(`  ${item.id}: ${item.reason}`);
  }
  if (existing.length > 0) {
    log('existing rows:');
    for (const item of existing) log(`  ${item.id}: ${item.state}`);
  }

  if (!execute) {
    log('\nDRY RUN only. Use --execute to import.');
    if (invalid.length > 0) log('Add --skip-invalid to import valid rows only.');
    return;
  }
  if (invalid.length > 0 && !skipInvalid) {
    throw new Error('Invalid rows present; use --skip-invalid to import the valid subset.');
  }

  const curator = await getCurator();
  const admin = await getAdmin();
  const curatorActor: Actor = { id: curator.id, role: curator.role };
  const adminActor: Actor = { id: admin.id, role: admin.role };
  let imported = 0;
  let skipped = 0;
  let failed = 0;

  for (let index = 0; index < selected.length; index += 1) {
    const item = selected[index];
    if (!item) continue;
    try {
      const [existingRow] = await db
        .select()
        .from(prompts)
        .where(eq(prompts.externalRef, item.externalRef))
        .limit(1);

      let promptId: string;
      if (existingRow) {
        if (existingRow.ownerId !== curator.id) {
          throw new Error(`external_ref belongs to another owner: ${existingRow.ownerId}`);
        }
        promptId = existingRow.id;
        skipped += 1;
      } else {
        const imageBuffer = readFileSync(path.join(imageDir, item.imageFile));
        const media = await createMediaFromBuffer({
          buffer: imageBuffer,
          ownerId: curator.id,
        });
        const created = await createPrompt(curatorActor, {
          type: 'image',
          title: item.title,
          promptZh: item.promptZh,
          promptEn: item.promptEn,
          negativePrompt: null,
          nsfwLevel: item.nsfwLevel,
          tags: item.tags,
          mediaIds: [media.media.id],
          source: 'import',
          sourceUrl: item.image ?? null,
          sourceSite: 'truejpeg.com',
          credit: 'truejpeg.com',
          clientRef: `import-${item.id}`,
        });
        promptId = String(created.id);
        imported += 1;
      }

      const [row] = await db.select().from(prompts).where(eq(prompts.id, promptId)).limit(1);
      if (!row) throw new Error('prompt disappeared after create');
      if (
        row.visibility !== 'public' ||
        row.reviewStatus !== 'approved' ||
        row.reviewedHash !== row.contentHash ||
        row.blockedAt ||
        row.deletedAt
      ) {
        await adminPublishPrompt(adminActor, promptId, 'S12 initial import');
      }

      if ((index + 1) % 10 === 0 || index === selected.length - 1) {
        log(
          `progress ${index + 1}/${selected.length} imported=${imported} skipped=${skipped} failed=${failed}`,
        );
      }
    } catch (error) {
      failed += 1;
      log(`FAILED ${item.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  log(`\ndone imported=${imported} skipped=${skipped} failed=${failed} invalid=${invalid.length}`);
}

main()
  .catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
