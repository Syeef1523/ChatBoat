const DEFAULT_RTDB_URL = 'https://chatboat-official-default-rtdb.asia-southeast1.firebasedatabase.app';
const DEFAULT_RTDB_NODE = 'cb_9f4a7e2c8b1d5036e9a4c2f7b810d5e3';

function getRtdbBaseUrl(): string {
  const base = (process.env.FIREBASE_DATABASE_URL || DEFAULT_RTDB_URL).replace(/\/+$/, '');
  const node = process.env.CHATBOAT_RTDB_KEY || DEFAULT_RTDB_NODE;
  return `${base}/chatboat_server/${encodeURIComponent(node)}`;
}

export interface RtdbStateEnvelope {
  updatedAt: number;
  revision: number;
  payload: string;
}

export interface RtdbUploadRecord {
  ext: string;
  mimeType: string;
  base64: string;
  sizeBytes: number;
  createdAt: number;
}

export type RtdbReadResult<T> =
  | { status: 'ok'; data: T | null }
  | { status: 'denied' }
  | { status: 'error' };

const MAX_MEMORY_UPLOADS = 30;
const memoryUploadCache = new Map<string, RtdbUploadRecord>();

export function cacheUploadInMemory(imageId: string, record: RtdbUploadRecord): void {
  const safeId = imageId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) return;
  if (memoryUploadCache.has(safeId)) {
    memoryUploadCache.delete(safeId);
  }
  memoryUploadCache.set(safeId, record);
  while (memoryUploadCache.size > MAX_MEMORY_UPLOADS) {
    const oldestKey = memoryUploadCache.keys().next().value;
    if (!oldestKey) break;
    memoryUploadCache.delete(oldestKey);
  }
}

export function getCachedUploadFromMemory(imageId: string): RtdbUploadRecord | null {
  const safeId = imageId.replace(/[^a-zA-Z0-9_-]/g, '');
  const entry = memoryUploadCache.get(safeId);
  if (!entry) return null;
  memoryUploadCache.delete(safeId);
  memoryUploadCache.set(safeId, entry);
  return entry;
}

export async function fetchRtdbStateTimestamp(): Promise<RtdbReadResult<number>> {
  try {
    const res = await fetch(`${getRtdbBaseUrl()}/state/updatedAt.json`, {
      method: 'GET',
      signal: AbortSignal.timeout(3000),
    });
    if (res.status === 401 || res.status === 403) return { status: 'denied' };
    if (!res.ok) return { status: 'error' };
    const data = (await res.json()) as number | null;
    return { status: 'ok', data: typeof data === 'number' ? data : null };
  } catch {
    return { status: 'error' };
  }
}

export async function fetchRtdbState(): Promise<RtdbReadResult<RtdbStateEnvelope>> {
  try {
    const res = await fetch(`${getRtdbBaseUrl()}/state.json`, {
      method: 'GET',
      signal: AbortSignal.timeout(7000),
    });
    if (res.status === 401 || res.status === 403) return { status: 'denied' };
    if (!res.ok) return { status: 'error' };
    const data = (await res.json()) as RtdbStateEnvelope | null;
    return { status: 'ok', data };
  } catch {
    return { status: 'error' };
  }
}

export async function pushRtdbState(envelope: RtdbStateEnvelope): Promise<'ok' | 'denied' | 'error'> {
  try {
    const res = await fetch(`${getRtdbBaseUrl()}/state.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(envelope),
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 401 || res.status === 403) return 'denied';
    return res.ok ? 'ok' : 'error';
  } catch {
    return 'error';
  }
}

export async function pushRtdbUpload(
  imageId: string,
  record: RtdbUploadRecord
): Promise<'ok' | 'denied' | 'error'> {
  try {
    const safeId = imageId.replace(/[^a-zA-Z0-9_-]/g, '');
    const res = await fetch(`${getRtdbBaseUrl()}/uploads/${encodeURIComponent(safeId)}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
      signal: AbortSignal.timeout(15000),
    });
    if (res.status === 401 || res.status === 403) return 'denied';
    if (res.ok) {
      cacheUploadInMemory(safeId, record);
      return 'ok';
    }
    return 'error';
  } catch {
    return 'error';
  }
}

export async function fetchRtdbUpload(imageId: string): Promise<RtdbUploadRecord | null> {
  const cached = getCachedUploadFromMemory(imageId);
  if (cached) return cached;
  try {
    const safeId = imageId.replace(/[^a-zA-Z0-9_-]/g, '');
    const res = await fetch(`${getRtdbBaseUrl()}/uploads/${encodeURIComponent(safeId)}.json`, {
      method: 'GET',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as RtdbUploadRecord | null;
    if (!data || typeof data.base64 !== 'string') return null;
    cacheUploadInMemory(safeId, data);
    return data;
  } catch {
    return null;
  }
}
