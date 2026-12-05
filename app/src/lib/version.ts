export const APP_VERSION = '1.1.3';

export function normalizeVersionString(raw: string): string {
  return String(raw || '').trim().replace(/^v/i, '');
}

/**
 * Compares two dot-separated version strings (e.g. "1.1.4" vs "1.1.3").
 * Returns > 0 if `a` is newer than `b`, < 0 if `a` is older than `b`, and 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const cleanA = normalizeVersionString(a);
  const cleanB = normalizeVersionString(b);
  if (!cleanA || !cleanB) return 0;

  const pa = cleanA.split('.').map((part) => parseInt(part.replace(/\D.*$/, ''), 10) || 0);
  const pb = cleanB.split('.').map((part) => parseInt(part.replace(/\D.*$/, ''), 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);

  for (let i = 0; i < len; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function formatAppSize(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/(kb|mb|gb|tb|b)$/i.test(trimmed)) return trimmed;
  return `${trimmed}MB`;
}
