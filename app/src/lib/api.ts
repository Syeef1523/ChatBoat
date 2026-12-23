import { useEffect, useState } from 'react';

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const API_BASE_STORAGE_KEY = 'cb_api_base_url';
const SESSION_TOKEN_STORAGE_KEY = 'cb_session_token';
export const DEFAULT_CHATBOAT_BASE_URL = 'https://chatboat.orgs.bd';

type BackendMode = 'unknown' | 'server' | 'static';
let runtimeBackendMode: BackendMode = 'unknown';
let runtimeFallbackBaseUrl = '';
let detectModePromise: Promise<BackendMode> | null = null;
let staticBackendPromise: Promise<typeof import('./staticBackend')> | null = null;

function isAndroidLocalAssetOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.protocol === 'file:' ||
    window.location.hostname === 'appassets.androidplatform.net' ||
    window.location.hostname === 'localhost.localdomain'
  );
}

function loadStaticBackend() {
  if (!staticBackendPromise) {
    staticBackendPromise = import('./staticBackend');
  }
  return staticBackendPromise;
}

export function isStaticHtmlMode(): boolean {
  return runtimeBackendMode === 'static';
}

export async function detectBackendMode(): Promise<BackendMode> {
  if (getApiBaseUrl()) {
    runtimeBackendMode = 'server';
    return 'server';
  }
  if (runtimeBackendMode !== 'unknown') {
    return runtimeBackendMode;
  }
  if (!detectModePromise) {
    detectModePromise = (async () => {
      if (!isAndroidLocalAssetOrigin()) {
        try {
          const res = await fetch('/api/health', { method: 'GET', cache: 'no-store' });
          const contentType = (res.headers.get('content-type') || '').toLowerCase();
          if (res.ok && contentType.includes('application/json')) {
            const data = (await res.json()) as { ok?: boolean; service?: string };
            if (data?.ok && data?.service === 'ChatBoat') {
              runtimeBackendMode = 'server';
              return 'server';
            }
          }
        } catch {
          // Try hosted production origin if local relative API is unavailable
        }
      }

      if (isAndroidLocalAssetOrigin()) {
        try {
          const res = await fetch(`${DEFAULT_CHATBOAT_BASE_URL}/api/health`, {
            method: 'GET',
            cache: 'no-store',
          });
          const contentType = (res.headers.get('content-type') || '').toLowerCase();
          if (res.ok && contentType.includes('application/json')) {
            const data = (await res.json()) as { ok?: boolean; service?: string };
            if (data?.ok && data?.service === 'ChatBoat') {
              runtimeFallbackBaseUrl = DEFAULT_CHATBOAT_BASE_URL;
              runtimeBackendMode = 'server';
              return 'server';
            }
          }
        } catch {
          // Fallback to static mode if offline or remote host unreachable
        }
      }

      runtimeBackendMode = 'static';
      return 'static';
    })().finally(() => {
      detectModePromise = null;
    });
  }
  return detectModePromise;
}

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function getApiBaseUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL)
      : '';
  let stored = '';
  try {
    stored = localStorage.getItem(API_BASE_STORAGE_KEY) || '';
  } catch {
    stored = '';
  }
  return normalizeBaseUrl(stored || envUrl || runtimeFallbackBaseUrl);
}

export function setApiBaseUrl(url: string): string {
  const normalized = normalizeBaseUrl(url);
  runtimeBackendMode = 'unknown';
  runtimeFallbackBaseUrl = '';
  detectModePromise = null;
  try {
    if (normalized) {
      localStorage.setItem(API_BASE_STORAGE_KEY, normalized);
    } else {
      localStorage.removeItem(API_BASE_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function getSessionToken(): string {
  try {
    return localStorage.getItem(SESSION_TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setSessionToken(token: string | null | undefined): void {
  try {
    if (token) {
      localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
  try {
    const win = window as unknown as {
      ChatBoatAndroid?: { syncSessionToken?: (token: string, apiBase: string) => void };
    };
    win.ChatBoatAndroid?.syncSessionToken?.(token || '', getApiBaseUrl() || DEFAULT_CHATBOAT_BASE_URL);
  } catch {
    // ignore native bridge absence
  }
}

export function resolveApiUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  const base = getApiBaseUrl();
  if (!base) return url;
  return `${base}${url.startsWith('/') ? url : `/${url}`}`;
}

export function resolveAssetUrl(url: string): string {
  if (!url) return url;
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  if (url.startsWith('/api/')) {
    return resolveApiUrl(url);
  }
  return url;
}

export function resolveWsUrl(path = '/ws'): string {
  const base = getApiBaseUrl();
  const token = getSessionToken();
  let wsBase: string;
  if (base) {
    const parsed = new URL(base);
    const proto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    wsBase = `${proto}//${parsed.host}${path}`;
  } else {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    wsBase = `${proto}//${window.location.host}${path}`;
  }
  if (token) {
    const sep = wsBase.includes('?') ? '&' : '?';
    return `${wsBase}${sep}token=${encodeURIComponent(token)}`;
  }
  return wsBase;
}

export async function apiFetch<T = unknown>(url: string, options: RequestInit = {}): Promise<T> {
  const mode = await detectBackendMode();
  if (mode === 'static') {
    const mod = await loadStaticBackend();
    return mod.handleStaticApiRequest<T>(url, options, getSessionToken());
  }

  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const token = getSessionToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let res: Response;
  try {
    res = await fetch(resolveApiUrl(url), {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError(
      'Cannot reach the ChatBoat backend server. Please check your connection and try again.',
      0,
      'NO_BACKEND'
    );
  }

  const text = await res.text();
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const looksLikeHtml = contentType.includes('text/html') || /^\s*</.test(text);

  if (looksLikeHtml) {
    if (res.status === 403) {
      throw new ApiError(
        'Session authorization expired (403 Forbidden). Please refresh the page and try sending again.',
        403,
        'PROXY_FORBIDDEN'
      );
    }
    if (res.status === 401) {
      throw new ApiError('Authentication required. Please refresh or sign in again.', 401, 'UNAUTHENTICATED');
    }
    if (res.status === 200 || res.status === 404 || res.status === 405) {
      throw new ApiError(
        'Backend API server is not running on this address. Start with "npm start" or connect a ChatBoat Server URL below.',
        res.status || 404,
        'NO_BACKEND'
      );
    }
    throw new ApiError(
      `Server returned an unexpected error (${res.status}). Please refresh and retry.`,
      res.status,
      res.status >= 500 ? 'PROXY_ERROR' : undefined
    );
  }

  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      if (res.ok) {
        throw new ApiError(
          'Backend API returned an invalid response. Make sure the ChatBoat server is running.',
          502,
          'NO_BACKEND'
        );
      }
      data = { error: text || 'Unexpected server response' };
    }
  }

  if (!res.ok) {
    throw new ApiError(
      String(data.error || `Request failed (${res.status})`),
      res.status,
      data.code ? String(data.code) : undefined,
      data
    );
  }

  return data as T;
}

const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
const ALLOWED_EXT_RE = /\.(jpe?g|png|webp|gif)$/i;
const MAX_BYTES = 5 * 1024 * 1024;

export function validateImageFile(file: File): string | null {
  const mime = (file.type || '').toLowerCase();
  const hasAllowedMime = ALLOWED_TYPES.includes(mime);
  const hasAllowedExt = !mime && ALLOWED_EXT_RE.test(file.name || '');
  if (!hasAllowedMime && !hasAllowedExt) {
    return 'Unsupported format. Please choose a JPEG, PNG, WebP, or GIF image.';
  }
  if (file.size > MAX_BYTES) {
    return 'Image exceeds the 5 MB limit. Please choose a smaller file.';
  }
  return null;
}

export interface UploadedImageResult {
  imageId: string;
  url: string;
  thumbUrl: string;
  width: number | null;
  height: number | null;
}

export function useResolvedAssetUrl(url: string): string {
  const [state, setState] = useState<{ url: string; value: string }>(() => ({
    url,
    value: resolveAssetUrl(url),
  }));

  useEffect(() => {
    if (!url) {
      setState({ url: '', value: '' });
      return;
    }
    const baseResolved = resolveAssetUrl(url);
    setState({ url, value: baseResolved });
    if (!url.startsWith('/api/uploads/')) return;

    let cancelled = false;
    void detectBackendMode().then(async (mode) => {
      if (cancelled || mode !== 'static') return;
      const mod = await loadStaticBackend();
      const cached = mod.getCachedStaticAssetUrl(url);
      if (cached) {
        if (!cancelled) setState({ url, value: cached });
        return;
      }
      const dataUrl = await mod.resolveStaticAssetUrl(url);
      if (!cancelled && dataUrl) {
        setState({ url, value: dataUrl });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (!url) return '';
  return state.url === url ? state.value : resolveAssetUrl(url);
}

export async function compressImageFile(file: File): Promise<File> {
  if (file.type === 'image/gif' || file.size < 300 * 1024) {
    return file;
  }
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        const maxDim = 1280;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (!blob || blob.size >= file.size) {
              resolve(file);
              return;
            }
            const compressedFile = new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), {
              type: 'image/jpeg',
              lastModified: Date.now(),
            });
            resolve(compressedFile);
          },
          'image/jpeg',
          0.82
        );
      };
      img.onerror = () => resolve(file);
      img.src = e.target?.result as string;
    };
    reader.onerror = () => resolve(file);
    reader.readAsDataURL(file);
  });
}

export async function uploadImageWithProgress(
  file: File,
  context: 'avatar' | 'group' | 'channel' | 'chat' | 'group_chat' | 'channel_post' | 'story',
  onProgress?: (percent: number) => void
): Promise<UploadedImageResult> {
  const validationError = validateImageFile(file);
  if (validationError) {
    throw new ApiError(validationError, 400);
  }

  const optimizedFile = await compressImageFile(file);
  const mode = await detectBackendMode();
  if (mode === 'static') {
    const mod = await loadStaticBackend();
    return mod.handleStaticImageUpload(optimizedFile, context, getSessionToken(), onProgress);
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', resolveApiUrl('/api/upload/image'), true);
    xhr.withCredentials = true;
    const token = getSessionToken();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      const raw = xhr.responseText || '';
      const looksHtml = /^\s*</.test(raw);
      if (looksHtml) {
        reject(
          new ApiError(
            xhr.status === 403
              ? 'Session authorization expired (403 Forbidden). Please refresh the page and retry.'
              : xhr.status === 200 || xhr.status === 404 || xhr.status === 405
                ? 'Backend API server is not running on this address.'
                : `Image upload failed (${xhr.status}). Please retry.`,
            xhr.status,
            xhr.status === 403
              ? 'PROXY_FORBIDDEN'
              : xhr.status === 200 || xhr.status === 404 || xhr.status === 405
                ? 'NO_BACKEND'
                : 'PROXY_ERROR'
          )
        );
        return;
      }
      try {
        const parsed = JSON.parse(raw || '{}') as Record<string, unknown>;
        if (xhr.status >= 200 && xhr.status < 300 && typeof parsed.url === 'string') {
          resolve(parsed as unknown as UploadedImageResult);
        } else {
          reject(new ApiError(String(parsed.error || 'Upload failed'), xhr.status));
        }
      } catch {
        reject(new ApiError('Unexpected response from image server', xhr.status));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError('Network error while uploading image. Please retry.', 0));
    };

    const formData = new FormData();
    formData.append('context', context);
    formData.append('image', optimizedFile);
    xhr.send(formData);
  });
}

export function formatRelativeTime(ts: number): string {
  if (!ts) return '';
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'Just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) {
    return 'Yesterday';
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatMessageTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}

export function getMessageGapClass(
  prevCreatedAt: number | null | undefined,
  currCreatedAt: number,
  sameSender: boolean
): string {
  if (!prevCreatedAt) return 'mt-0';
  const diffMs = Math.max(0, currCreatedAt - prevCreatedAt);
  if (diffMs >= 5 * 60 * 1000) return 'mt-4';
  if (sameSender) return 'mt-0.5';
  if (diffMs <= 2 * 60 * 1000) return 'mt-1';
  return 'mt-1.5';
}
