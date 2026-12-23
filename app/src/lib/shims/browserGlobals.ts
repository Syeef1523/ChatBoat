// Browser polyfills for lightweight Node globals used inside ChatBoat's shared backend engine
// when running purely on static HTML hosting (GitHub Pages, Netlify static, HopWeb APK, etc.).

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-f]/gi, '');
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    let chunk = '';
    for (let j = 0; j < sub.length; j += 1) {
      chunk += String.fromCharCode(sub[j]);
    }
    binary += chunk;
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const normalized = b64.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + pad);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

const NativeUint8Array = Uint8Array as unknown as {
  new (arg?: number | ArrayLike<number> | ArrayBuffer): Uint8Array;
  prototype: Uint8Array;
};

export class BrowserBuffer extends NativeUint8Array {
  override toString(encoding: string = 'utf8'): string {
    const enc = String(encoding || 'utf8').toLowerCase();
    if (enc === 'hex') return bytesToHex(this);
    if (enc === 'base64') return bytesToBase64(this);
    if (enc === 'base64url') {
      return bytesToBase64(this).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
    }
    return textDecoder.decode(this);
  }

  static from(
    input: string | ArrayLike<number> | ArrayBufferView | ArrayBuffer,
    encoding?: string
  ): BrowserBuffer {
    if (typeof input === 'string') {
      const enc = String(encoding || 'utf8').toLowerCase();
      if (enc === 'hex') return new BrowserBuffer(hexToBytes(input));
      if (enc === 'base64' || enc === 'base64url') return new BrowserBuffer(base64ToBytes(input));
      return new BrowserBuffer(textEncoder.encode(input));
    }
    if (input instanceof ArrayBuffer) {
      return new BrowserBuffer(new Uint8Array(input));
    }
    if (ArrayBuffer.isView(input)) {
      return new BrowserBuffer(new Uint8Array(input.buffer, input.byteOffset, input.byteLength));
    }
    return new BrowserBuffer(Uint8Array.from(input));
  }

  static alloc(size: number, fill = 0): BrowserBuffer {
    const buf = new BrowserBuffer(size);
    if (fill !== 0) buf.fill(fill);
    return buf;
  }

  static concat(list: ArrayLike<number>[]): BrowserBuffer {
    let total = 0;
    for (const item of list) total += item.length;
    const out = new BrowserBuffer(total);
    let offset = 0;
    for (const item of list) {
      out.set(item, offset);
      offset += item.length;
    }
    return out;
  }

  static isBuffer(obj: unknown): obj is BrowserBuffer {
    return obj instanceof BrowserBuffer || obj instanceof Uint8Array;
  }
}

const g = globalThis as Record<string, unknown>;
if (typeof g.process === 'undefined') {
  g.process = {
    env: {},
    cwd: () => '/',
    pid: 1,
  };
}
if (typeof g.Buffer === 'undefined') {
  g.Buffer = BrowserBuffer;
}
