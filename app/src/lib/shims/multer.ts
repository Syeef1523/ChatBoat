function multerShim(_opts?: unknown) {
  return {
    single: (_fieldName: string) => {
      return (_req: unknown, _res: unknown, cb: (err?: Error | null) => void) => {
        cb(null);
      };
    },
  };
}

multerShim.memoryStorage = () => ({});

export default multerShim;
