function joinParts(parts: string[]): string {
  const joined = parts.filter(Boolean).join('/').replace(/\/+/g, '/');
  return joined || '/';
}

const pathShim = {
  sep: '/',
  join: (...parts: string[]) => joinParts(parts),
  resolve: (...parts: string[]) => {
    const out = joinParts(parts);
    return out.startsWith('/') ? out : `/${out}`;
  },
  basename: (p: string) => {
    const clean = String(p || '').replace(/\/+$/, '');
    const idx = clean.lastIndexOf('/');
    return idx >= 0 ? clean.slice(idx + 1) : clean;
  },
  extname: (p: string) => {
    const base = pathShim.basename(p);
    const idx = base.lastIndexOf('.');
    return idx > 0 ? base.slice(idx) : '';
  },
};

export default pathShim;
export const sep = pathShim.sep;
export const join = pathShim.join;
export const resolve = pathShim.resolve;
export const basename = pathShim.basename;
export const extname = pathShim.extname;
