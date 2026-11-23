import type { LookupOptions } from 'node:dns';
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { UPLOAD_LIMITS } from '@promptai/shared';
import { AppError } from '../errors';

const MAX_BYTES = UPLOAD_LIMITS.imageMaxBytes;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 10_000;

interface ResolvedHost {
  address: string;
  family: 4 | 6;
}

interface RedirectResult {
  redirect: string;
}

interface BufferResult {
  buffer: Buffer;
  contentType?: string;
}

type FetchResult = RedirectResult | BufferResult;

export function isPrivateIp(address: string): boolean {
  const version = isIP(address);

  if (version === 4) {
    const parts = address.split('.').map(Number);
    const [a, b, c] = parts;
    if (a === undefined || b === undefined || c === undefined) return true;

    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0 && c === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;

    return false;
  }

  if (version === 6) {
    const normalized = address.toLowerCase();

    if (normalized === '::' || normalized === '::1') return true;
    if (/^fe[89ab]/.test(normalized)) return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('ff')) return true;

    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice('::ffff:'.length);
      return isIP(mapped) === 4 ? isPrivateIp(mapped) : true;
    }

    return false;
  }

  return true;
}

async function resolvePublicHost(hostname: string): Promise<ResolvedHost[]> {
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local')) {
    throw new AppError('REMOTE_FETCH_BLOCKED', 'Local hostnames are not allowed.');
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new AppError('REMOTE_FETCH_BLOCKED', 'Unable to resolve remote host.');
  }

  if (records.length === 0) {
    throw new AppError('REMOTE_FETCH_BLOCKED', 'Unable to resolve remote host.');
  }

  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new AppError('REMOTE_FETCH_BLOCKED', 'Private network addresses are not allowed.');
    }
  }

  return records.map((record) => ({
    address: record.address,
    family: record.family === 6 ? 6 : 4,
  }));
}

function assertProtocol(url: URL): void {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new AppError('REMOTE_FETCH_BLOCKED', 'Only http(s) URLs are allowed.');
  }
}

async function requestOnce(url: URL): Promise<FetchResult> {
  const addresses = await resolvePublicHost(url.hostname);
  const pinned = addresses[0];
  if (!pinned) throw new AppError('REMOTE_FETCH_BLOCKED', 'Unable to resolve remote host.');

  const requestOptions = {
    protocol: url.protocol,
    hostname: url.hostname,
    port: url.port || undefined,
    path: `${url.pathname}${url.search}`,
    method: 'GET',
    headers: {
      'user-agent': 'Prompt-AI.ART/0.1 (+https://prompt-ai.art)',
      accept: 'image/*',
    },
    timeout: TIMEOUT_MS,
    autoSelectFamily: false,
    lookup: (
      _hostname: string,
      _options: LookupOptions,
      callback: (error: NodeJS.ErrnoException | null, address: string, family: number) => void,
    ) => {
      callback(null, pinned.address, pinned.family);
    },
  } as http.RequestOptions;

  const request = (url.protocol === 'https:' ? https.request : http.request) as typeof http.request;

  return new Promise<FetchResult>((resolve, reject) => {
    let settled = false;

    const fail = (error: unknown): void => {
      if (settled) return;
      settled = true;
      reject(
        error instanceof AppError
          ? error
          : new AppError('REMOTE_FETCH_BLOCKED', 'Failed to fetch remote image.'),
      );
    };

    const succeed = (value: FetchResult): void => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const req = request(requestOptions, (res) => {
      const status = res.statusCode ?? 0;

      if ([301, 302, 303, 307, 308].includes(status)) {
        const location = res.headers.location;
        res.resume();
        if (!location) {
          fail(new AppError('REMOTE_FETCH_BLOCKED', 'Redirect without location.'));
          return;
        }
        succeed({ redirect: new URL(location, url).toString() });
        return;
      }

      if (status !== 200) {
        res.resume();
        fail(new AppError('REMOTE_FETCH_BLOCKED', `Remote server returned ${status}.`));
        return;
      }

      const declaredLength = Number(res.headers['content-length'] ?? 0);
      if (Number.isFinite(declaredLength) && declaredLength > MAX_BYTES) {
        res.resume();
        fail(new AppError('MEDIA_INVALID', 'Remote image is too large.'));
        return;
      }

      const chunks: Buffer[] = [];
      let size = 0;

      res.on('data', (chunk: Buffer) => {
        if (settled) return;
        size += chunk.length;
        if (size > MAX_BYTES) {
          req.destroy();
          fail(new AppError('MEDIA_INVALID', 'Remote image is too large.'));
          return;
        }
        chunks.push(chunk);
      });

      res.on('end', () => {
        const contentType = res.headers['content-type'];
        succeed({
          buffer: Buffer.concat(chunks),
          contentType: typeof contentType === 'string' ? contentType : undefined,
        });
      });

      res.on('error', fail);
    });

    req.on('timeout', () => {
      req.destroy();
      fail(new AppError('REMOTE_FETCH_BLOCKED', 'Remote request timed out.'));
    });
    req.on('error', fail);
    req.end();
  });
}

export async function assertPublicHttpUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new AppError('VALIDATION_FAILED', 'Invalid URL.');
  }
  assertProtocol(url);
  await resolvePublicHost(url.hostname);
  return url;
}

export async function downloadRemoteImage(
  rawUrl: string,
): Promise<{ buffer: Buffer; finalUrl: string; contentType?: string }> {
  let current: URL;
  try {
    current = new URL(rawUrl);
  } catch {
    throw new AppError('VALIDATION_FAILED', 'Invalid URL.');
  }

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    assertProtocol(current);
    const result = await requestOnce(current);

    if ('redirect' in result) {
      try {
        current = new URL(result.redirect, current);
      } catch {
        throw new AppError('REMOTE_FETCH_BLOCKED', 'Invalid redirect URL.');
      }
      continue;
    }

    return {
      buffer: result.buffer,
      finalUrl: current.toString(),
      contentType: result.contentType,
    };
  }

  throw new AppError('REMOTE_FETCH_BLOCKED', 'Too many redirects.');
}
