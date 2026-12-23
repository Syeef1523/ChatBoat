export async function lookup(_hostname: string, _options?: unknown): Promise<Array<{ address: string; family: number }>> {
  throw new Error('DNS lookup is unavailable in static browser runtime.');
}

const dnsPromisesShim = {
  lookup,
};

export default dnsPromisesShim;
