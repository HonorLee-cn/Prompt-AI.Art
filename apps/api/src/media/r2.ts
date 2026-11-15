import { randomUUID } from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { decryptSecret } from '../lib/crypto';
import { getSiteSettings, type SiteSettings } from '../admin/settings';
import { AppError } from '../errors';

export interface R2Config {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export function r2ConfigFromSettings(settings: SiteSettings): R2Config | null {
  if (!settings.r2Endpoint || !settings.r2Bucket) return null;
  if (!settings.r2AccessKeyIdEnc || !settings.r2SecretAccessKeyEnc) return null;

  const accessKeyId = decryptSecret(settings.r2AccessKeyIdEnc);
  const secretAccessKey = decryptSecret(settings.r2SecretAccessKeyEnc);
  if (!accessKeyId || !secretAccessKey) return null;

  return {
    endpoint: settings.r2Endpoint.replace(/\/$/, ''),
    bucket: settings.r2Bucket,
    accessKeyId,
    secretAccessKey,
  };
}

export function createR2Client(config: R2Config): S3Client {
  return new S3Client({
    region: 'auto',
    endpoint: config.endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
}

export async function getR2Config(): Promise<R2Config> {
  const config = r2ConfigFromSettings(await getSiteSettings());
  if (!config) throw new AppError('STORAGE_NOT_CONFIGURED', 'Cloud storage is not configured.');
  return config;
}

export async function putR2Object(
  config: R2Config,
  key: string,
  body: Buffer,
  contentType: string,
): Promise<string | null> {
  const client = createR2Client(config);
  try {
    const result = await client.send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable',
        Metadata: { 'x-robots-tag': 'noindex' },
      }),
    );
    return result.ETag ?? null;
  } finally {
    client.destroy();
  }
}

export async function getR2Object(
  config: R2Config,
  key: string,
): Promise<{ body: Buffer; contentType: string | null }> {
  const client = createR2Client(config);
  try {
    const result = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: key }));
    if (!result.Body) throw new AppError('STORAGE_UPLOAD_FAILED', 'Cloud object has no body.');
    const bytes = await result.Body.transformToByteArray();
    return {
      body: Buffer.from(bytes),
      contentType: result.ContentType ?? null,
    };
  } finally {
    client.destroy();
  }
}

export async function deleteR2Object(config: R2Config, key: string): Promise<void> {
  const client = createR2Client(config);
  try {
    await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
  } finally {
    client.destroy();
  }
}

export async function testR2Connection(): Promise<{
  ok: true;
  bucket: string;
  latencyMs: number;
}> {
  const config = await getR2Config();
  const client = createR2Client(config);
  const started = Date.now();
  const key = `__promptai_test__/${randomUUID()}.txt`;

  try {
    await client.send(new HeadBucketCommand({ Bucket: config.bucket }));
    const payload = Buffer.from(`prompt-ai-art-r2-test ${new Date().toISOString()}`);
    await client.send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: key,
        Body: payload,
        ContentType: 'text/plain; charset=utf-8',
      }),
    );
    const read = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: key }));
    if (!read.Body) throw new Error('R2 returned an empty test object.');
    const bytes = await read.Body.transformToByteArray();
    if (Buffer.from(bytes).toString('utf8') !== payload.toString('utf8')) {
      throw new Error('R2 test object content mismatch.');
    }
    return { ok: true, bucket: config.bucket, latencyMs: Date.now() - started };
  } finally {
    await client
      .send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }))
      .catch(() => undefined);
    client.destroy();
  }
}
