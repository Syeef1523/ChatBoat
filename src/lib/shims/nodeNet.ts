const IPV4_RE = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const IPV6_RE = /^[0-9a-fA-F:]+$/;

export function isIPv4(input: string): boolean {
  return typeof input === 'string' && IPV4_RE.test(input.trim());
}

export function isIPv6(input: string): boolean {
  if (typeof input !== 'string') return false;
  const s = input.trim();
  if (!s.includes(':') || !IPV6_RE.test(s)) return false;
  const parts = s.split('::');
  if (parts.length > 2) return false;
  return true;
}

export function isIP(input: string): 0 | 4 | 6 {
  if (isIPv4(input)) return 4;
  if (isIPv6(input)) return 6;
  return 0;
}

const netShim = {
  isIPv4,
  isIPv6,
  isIP,
};

export default netShim;
