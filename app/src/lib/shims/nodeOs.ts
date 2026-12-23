const osShim = {
  tmpdir: () => '/tmp',
};

export default osShim;
export const tmpdir = osShim.tmpdir;
