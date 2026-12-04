import './shims/browserGlobals';
import { BrowserBuffer } from './shims/browserGlobals';
import type { ShimDispatchResult, ShimRequest } from './shims/express';
import { ApiError } from './api';
import { attachAuth } from '../../server/middleware.ts';
import { createApiRouter } from '../../server/routes.ts';
import { ensureRtdbReady, syncLatestFromRtdbIfStale } from '../../server/store.ts';
import { fetchRtdbUpload } from '../../server/rtdb.ts';

type StaticRouterInstance = {
  use: (fn: unknown) => void;
  dispatch: (input: {
    method: string;
    path: string;
    query?: Record<string, string>;
    body?: Record<string, unknown>;
    headers?: Record<string, string>;
    file?: ShimRequest['file'];
  }) => Promise<ShimDispatchResult>;
};

let cachedRouter: StaticRouterInstance | null = null;
const uploadDataUrlCache = new Map<string, string>();
const inflightUploads = new Map<string, Promise<string>>();

function getStaticRouter(): StaticRouterInstance {
  if (!cachedRouter) {
    const router = createApiRouter() as unknown as StaticRouterInstance;
    const authWrapper = (req: unknown, res: unknown, next: () => void) => {
      attachAuth(req as Parameters<typeof attachAuth>[0], res as Parameters<typeof attachAuth>[1], next);
    };
    router.use(authWrapper);
    cachedRouter = router;
  }
  return cachedRouter;
}

function parseApiPathAndQuery(rawUrl: string): { path: string; query: Record<string, string> } {
  const [beforeHash] = rawUrl.split('#');
  const qIdx = beforeHash.indexOf('?');
  const rawPath = qIdx >= 0 ? beforeHash.slice(0, qIdx) : beforeHash;
  const rawQuery = qIdx >= 0 ? beforeHash.slice(qIdx + 1) : '';
  let path = rawPath;
  if (path.startsWith('/api/')) {
    path = path.slice(4);
  } else if (path === '/api') {
    path = '/';
  }
  const query: Record<string, string> = {};
  if (rawQuery) {
    const params = new URLSearchParams(rawQuery);
    params.forEach((value, key) => {
      query[key] = value;
    });
  }
  return { path, query };
}

export async function handleStaticApiRequest<T = unknown>(
  url: string,
  options: RequestInit = {},
  token = ''
): Promise<T> {
  const { path, query } = parseApiPathAndQuery(url);
  const method = String(options.method || 'GET').toUpperCase();

  await ensureRtdbReady();
  if (path !== '/health') {
    await syncLatestFromRtdbIfStale(method === 'GET' ? 1500 : 0);
  }

  let parsedBody: Record<string, unknown> = {};
  if (typeof options.body === 'string' && options.body.trim()) {
    try {
      parsedBody = JSON.parse(options.body) as Record<string, unknown>;
    } catch {
      parsedBody = {};
    }
  }

  const headers: Record<string, string> = {
    'user-agent': typeof navigator !== 'undefined' ? navigator.userAgent : 'ChatBoat Static Web',
  };
  if (token) {
    headers['authorization'] = `Bearer ${token}`;
  }

  const router = getStaticRouter();
  const res = await router.dispatch({ method, path, query, body: parsedBody, headers });
  const data = (res.body && typeof res.body === 'object' ? res.body : {}) as Record<string, unknown>;

  if (res.status >= 400) {
    throw new ApiError(
      String(data.error || `Request failed (${res.status})`),
      res.status,
      data.code ? String(data.code) : undefined
    );
  }

  return data as T;
}

export async function handleStaticImageUpload(
  file: File,
  context: 'avatar' | 'group' | 'channel' | 'chat' | 'group_chat' | 'channel_post' | 'story',
  token = '',
  onProgress?: (percent: number) => void
): Promise<{ imageId: string; url: string; thumbUrl: string; width: number | null; height: number | null }> {
  onProgress?.(15);
  await ensureRtdbReady();
  await syncLatestFromRtdbIfStale(0);

  const arrayBuffer = await file.arrayBuffer();
  onProgress?.(45);
  const buffer = BrowserBuffer.from(new Uint8Array(arrayBuffer));

  const headers: Record<string, string> = {
    'user-agent': typeof navigator !== 'undefined' ? navigator.userAgent : 'ChatBoat Static Web',
  };
  if (token) {
    headers['authorization'] = `Bearer ${token}`;
  }

  const router = getStaticRouter();
  const res = await router.dispatch({
    method: 'POST',
    path: '/upload/image',
    body: { context },
    headers,
    file: {
      fieldname: 'image',
      originalname: file.name || 'image.jpg',
      mimetype: file.type || 'image/jpeg',
      size: file.size,
      buffer: buffer as unknown as ShimRequest['file'] extends { buffer: infer B } ? B : never,
    },
  });
  onProgress?.(95);

  const data = (res.body && typeof res.body === 'object' ? res.body : {}) as Record<string, unknown>;
  if (res.status >= 400 || typeof data.url !== 'string') {
    throw new ApiError(String(data.error || 'Image upload failed'), res.status || 500);
  }

  const url = String(data.url);
  if (url.startsWith('/api/uploads/')) {
    const cleanPath = url.split('?')[0];
    const mime = file.type || 'image/jpeg';
    uploadDataUrlCache.set(cleanPath, `data:${mime};base64,${buffer.toString('base64')}`);
  }
  onProgress?.(100);

  return data as unknown as {
    imageId: string;
    url: string;
    thumbUrl: string;
    width: number | null;
    height: number | null;
  };
}

export function getCachedStaticAssetUrl(url: string): string | null {
  if (!url || !url.startsWith('/api/uploads/')) return null;
  const cleanPath = url.split('?')[0];
  return uploadDataUrlCache.get(cleanPath) || null;
}

export async function resolveStaticAssetUrl(url: string): Promise<string> {
  if (!url || !url.startsWith('/api/uploads/')) return url;
  const cleanPath = url.split('?')[0];
  const cached = uploadDataUrlCache.get(cleanPath);
  if (cached) return cached;

  const existing = inflightUploads.get(cleanPath);
  if (existing) return existing;

  const match = /^\/api\/uploads\/([a-zA-Z0-9_-]+)\.(jpg|jpeg|png|webp|gif)$/i.exec(cleanPath);
  if (!match) return url;
  const imageId = match[1];

  const promise = (async () => {
    try {
      const record = await fetchRtdbUpload(imageId);
      if (record?.base64) {
        const mime = record.mimeType || 'image/jpeg';
        const dataUrl = `data:${mime};base64,${record.base64}`;
        uploadDataUrlCache.set(cleanPath, dataUrl);
        return dataUrl;
      }
    } catch {
      // ignore missing upload
    } finally {
      inflightUploads.delete(cleanPath);
    }
    return url;
  })();

  inflightUploads.set(cleanPath, promise);
  return promise;
}
