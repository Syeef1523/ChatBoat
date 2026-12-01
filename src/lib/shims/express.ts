export interface ShimRequest {
  method: string;
  path: string;
  url: string;
  params: Record<string, string>;
  query: Record<string, string>;
  body: Record<string, unknown>;
  headers: Record<string, string>;
  cookies: Record<string, string>;
  file?: {
    fieldname: string;
    originalname: string;
    mimetype: string;
    size: number;
    buffer: Uint8Array & { toString: (enc?: string) => string };
  };
  ip: string;
  secure: boolean;
  [key: string]: unknown;
}

export interface ShimDispatchResult {
  status: number;
  headers: Record<string, string>;
  body: unknown;
}

type RouteHandler = (req: ShimRequest, res: unknown, next: (err?: unknown) => void) => unknown;

interface RegisteredRoute {
  method: string;
  pattern: string;
  regex: RegExp;
  paramNames: string[];
  handlers: RouteHandler[];
}

function compileRoutePattern(pattern: string): { regex: RegExp; paramNames: string[] } {
  const paramNames: string[] = [];
  const clean = pattern === '/' ? '' : pattern.replace(/\/+$/, '');
  const parts = clean.split('/').filter(Boolean);
  const regexParts = parts.map((segment) => {
    if (segment.startsWith(':')) {
      paramNames.push(segment.slice(1));
      return '([^/]+)';
    }
    return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  });
  const regex = new RegExp(`^/${regexParts.join('/')}$`);
  return { regex, paramNames };
}

export function Router() {
  const routes: RegisteredRoute[] = [];
  const middlewares: RouteHandler[] = [];

  const add = (method: string, pattern: string, ...handlers: RouteHandler[]) => {
    const { regex, paramNames } = compileRoutePattern(pattern);
    routes.push({ method: method.toUpperCase(), pattern, regex, paramNames, handlers });
  };

  const router = {
    get: (pattern: string, ...handlers: RouteHandler[]) => add('GET', pattern, ...handlers),
    post: (pattern: string, ...handlers: RouteHandler[]) => add('POST', pattern, ...handlers),
    patch: (pattern: string, ...handlers: RouteHandler[]) => add('PATCH', pattern, ...handlers),
    put: (pattern: string, ...handlers: RouteHandler[]) => add('PUT', pattern, ...handlers),
    delete: (pattern: string, ...handlers: RouteHandler[]) => add('DELETE', pattern, ...handlers),
    use: (...fns: RouteHandler[]) => {
      for (const fn of fns) {
        if (typeof fn === 'function') middlewares.push(fn);
      }
    },

    async dispatch(input: {
      method: string;
      path: string;
      query?: Record<string, string>;
      body?: Record<string, unknown>;
      headers?: Record<string, string>;
      file?: ShimRequest['file'];
    }): Promise<ShimDispatchResult> {
      const normalizedPath = input.path === '/' ? '/' : input.path.replace(/\/+$/, '') || '/';
      const upperMethod = input.method.toUpperCase();

      for (const route of routes) {
        if (route.method !== upperMethod) continue;
        const match = route.regex.exec(normalizedPath);
        if (!match) continue;

        const params: Record<string, string> = {};
        for (let i = 0; i < route.paramNames.length; i += 1) {
          params[route.paramNames[i]] = decodeURIComponent(match[i + 1] || '');
        }

        const req: ShimRequest = {
          method: upperMethod,
          path: normalizedPath,
          url: normalizedPath,
          params,
          query: input.query || {},
          body: input.body || {},
          headers: input.headers || {},
          cookies: {},
          file: input.file,
          ip: '127.0.0.1',
          secure: typeof window !== 'undefined' && window.location.protocol === 'https:',
        };

        let statusCode = 200;
        const outHeaders: Record<string, string> = {};
        let finished = false;
        let resolveDone!: (result: ShimDispatchResult) => void;
        const donePromise = new Promise<ShimDispatchResult>((resolve) => {
          resolveDone = resolve;
        });

        const finish = (body: unknown) => {
          if (finished) return;
          finished = true;
          resolveDone({ status: statusCode, headers: outHeaders, body });
        };

        const res = {
          status(code: number) {
            statusCode = code;
            return res;
          },
          setHeader(name: string, value: string) {
            outHeaders[name.toLowerCase()] = String(value);
            return res;
          },
          cookie() {
            return res;
          },
          clearCookie() {
            return res;
          },
          json(data: unknown) {
            finish(data);
            return res;
          },
          send(data: unknown) {
            finish(data);
            return res;
          },
          sendFile() {
            finish(null);
            return res;
          },
        };

        const chain = [...middlewares, ...route.handlers];
        let idx = 0;
        const runNext = async (err?: unknown): Promise<void> => {
          if (finished) return;
          if (err) {
            statusCode = 500;
            finish({ error: err instanceof Error ? err.message : 'Unexpected static runtime error.' });
            return;
          }
          if (idx >= chain.length) {
            finish({});
            return;
          }
          const handler = chain[idx];
          idx += 1;
          try {
            const ret = handler(req, res, (nextErr?: unknown) => {
              void runNext(nextErr);
            });
            if (ret && typeof (ret as Promise<unknown>).then === 'function') {
              await ret;
            }
          } catch (thrown) {
            statusCode = 500;
            finish({ error: thrown instanceof Error ? thrown.message : 'Unexpected static runtime error.' });
          }
        };

        void runNext();
        return await donePromise;
      }

      return { status: 404, headers: {}, body: { error: 'API endpoint not found.' } };
    },
  };

  return router;
}

export default { Router };
