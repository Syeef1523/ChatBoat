const fsShim = {
  existsSync: () => false,
  mkdirSync: () => {},
  readFileSync: () => '',
  promises: {
    mkdir: async () => {},
    writeFile: async () => {},
    rename: async () => {},
    readFile: async () => new Uint8Array(0),
  },
};

export default fsShim;
export const existsSync = fsShim.existsSync;
export const mkdirSync = fsShim.mkdirSync;
export const readFileSync = fsShim.readFileSync;
export const promises = fsShim.promises;
