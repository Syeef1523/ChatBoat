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

export async function fetchRtdbStateTimestamp(): Promise<RtdbReadResult<number>> {
  try {
    const res = await fetch(`${getRtdbBaseUrl()}/state/updatedAt.json`, {
      method: 'GET',
      signal: AbortSignal.timeout(4000),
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
      signal: AbortSignal.timeout(8000),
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
      signal: AbortSignal.timeout(10000),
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
    return res.ok ? 'ok' : 'error';
  } catch {
    return 'error';
  }
}

export async function fetchRtdbUpload(imageId: string): Promise<RtdbUploadRecord | null> {
  try {
    const safeId = imageId.replace(/[^a-zA-Z0-9_-]/g, '');
    const res = await fetch(`${getRtdbBaseUrl()}/uploads/${encodeURIComponent(safeId)}.json`, {
      method: 'GET',
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as RtdbUploadRecord | null;
    if (!data || typeof data.base64 !== 'string') return null;
    return data;
  } catch {
    return null;
  }
}
