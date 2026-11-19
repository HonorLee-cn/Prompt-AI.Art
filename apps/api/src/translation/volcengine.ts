import { createHash, createHmac } from 'node:crypto';
import { AppError } from '../errors';
import type { TranslationApiRuntime } from './config';

const VOLC_ENDPOINT = 'https://translate.volcengineapi.com';
const VOLC_HOST = 'translate.volcengineapi.com';
const VOLC_REGION = 'cn-north-1';
const VOLC_SERVICE = 'translate';
const VOLC_QUERY = 'Action=TranslateText&Version=2020-06-01';
const API_TIMEOUT_MS = 15_000;

interface VolcTranslateResponse {
  TranslationList?: Array<{ Translation?: string; DetectedSourceLanguage?: string }>;
  ResponseMetadata?: {
    RequestId?: string;
    Error?: { Code?: string; Message?: string };
  };
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function hmacBytes(key: string | Buffer, value: string): Buffer {
  return createHmac('sha256', key).update(value, 'utf8').digest();
}

function signingKey(secretAccessKey: string, dateStamp: string): Buffer {
  const dateKey = hmacBytes(secretAccessKey, dateStamp);
  const regionKey = hmacBytes(dateKey, VOLC_REGION);
  const serviceKey = hmacBytes(regionKey, VOLC_SERVICE);
  return hmacBytes(serviceKey, 'request');
}

function formatVolcDate(now: Date): string {
  return now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function mapLanguage(language: 'zh' | 'en'): string {
  return language === 'zh' ? 'zh' : 'en';
}

export interface VolcSignedRequest {
  url: string;
  body: string;
  headers: Record<string, string>;
}

export function buildVolcSignedRequest(
  input: {
    accessKeyId: string;
    secretAccessKey: string;
    text: string;
    from: 'zh' | 'en' | 'auto';
    to: 'zh' | 'en';
  },
  now = new Date(),
): VolcSignedRequest {
  const xDate = formatVolcDate(now);
  const dateStamp = xDate.slice(0, 8);
  const body = JSON.stringify({
    ...(input.from === 'auto' ? {} : { SourceLanguage: mapLanguage(input.from) }),
    TargetLanguage: mapLanguage(input.to),
    TextList: [input.text],
  });
  const payloadHash = sha256Hex(body);
  const canonicalHeaders = [
    'content-type:application/json',
    `host:${VOLC_HOST}`,
    `x-content-sha256:${payloadHash}`,
    `x-date:${xDate}`,
  ].join('\n');
  const signedHeaders = 'content-type;host;x-content-sha256;x-date';
  const canonicalRequest = [
    'POST',
    '/',
    VOLC_QUERY,
    `${canonicalHeaders}\n`,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${VOLC_REGION}/${VOLC_SERVICE}/request`;
  const stringToSign = [
    'HMAC-SHA256',
    xDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join('\n');
  const signature = createHmac('sha256', signingKey(input.secretAccessKey, dateStamp))
    .update(stringToSign, 'utf8')
    .digest('hex');

  return {
    url: `${VOLC_ENDPOINT}?${VOLC_QUERY}`,
    body,
    headers: {
      Authorization:
        `HMAC-SHA256 Credential=${input.accessKeyId}/${scope}, ` +
        `SignedHeaders=${signedHeaders}, Signature=${signature}`,
      'Content-Type': 'application/json',
      'X-Content-Sha256': payloadHash,
      'X-Date': xDate,
    },
  };
}

export async function translateWithVolcengine(
  api: TranslationApiRuntime,
  text: string,
  from: 'zh' | 'en' | 'auto',
  to: 'zh' | 'en',
): Promise<string> {
  if (!api.secretKey) {
    throw new AppError(
      'TRANSLATION_FAILED',
      '火山引擎文本翻译缺少 Secret Access Key。',
    );
  }

  const request = buildVolcSignedRequest({
    accessKeyId: api.apiKey,
    secretAccessKey: api.secretKey,
    text,
    from,
    to,
  });

  let response: Response;
  try {
    response = await fetch(request.url, {
      method: 'POST',
      headers: request.headers,
      body: request.body,
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new AppError('TRANSLATION_FAILED', '火山引擎文本翻译请求超时。');
    }
    throw new AppError(
      'TRANSLATION_FAILED',
      '火山引擎文本翻译网络请求失败。',
    );
  }

  const raw = await response.text();
  let payload: VolcTranslateResponse;
  try {
    payload = JSON.parse(raw) as VolcTranslateResponse;
  } catch {
    throw new AppError(
      'TRANSLATION_FAILED',
      `火山引擎文本翻译返回无效响应（HTTP ${response.status}）。`,
    );
  }

  const providerError = payload.ResponseMetadata?.Error;
  if (!response.ok || providerError) {
    const code = providerError?.Code ? ` ${providerError.Code}` : '';
    const message = providerError?.Message ? `：${providerError.Message}` : '';
    throw new AppError(
      'TRANSLATION_FAILED',
      `火山引擎文本翻译失败${code}${message}`,
    );
  }

  const translated = payload.TranslationList?.[0]?.Translation?.trim();
  if (!translated) {
    throw new AppError('TRANSLATION_FAILED', '火山引擎文本翻译未返回文本。');
  }
  return translated;
}
