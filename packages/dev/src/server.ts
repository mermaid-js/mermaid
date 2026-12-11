/**
 * The dev server (`pnpm dev`) and the Playwright page server, on node:http. Requests go through
 * a route table in order (first match wins); anything no route takes falls through to the page
 * build (the `entries`, under `/build/`) and then to `www/` on disk.
 *
 * It also builds mermaid (with plugin-interactions) from source as ESM at `/mermaid.esm.mjs`,
 * split as production splits it: what loads lazily there (diagram types, ELK) is a chunk under
 * `/chunks/mermaid.esm/` here, fetched on first use. With `watch`, a change under any
 * `packages/<name>/src` (or `www/`) rebuilds both contexts and broadcasts on `GET /events`;
 * `/dev/reload.js` reloads a page then.
 *
 * Both builds are held in memory: they run at startup and on `rebuild`, never per request.
 * esbuild's own serve rebuilt on any request that came more than a moment after its last
 * build, so a page that loads its modules in waves paid a whole page build per wave, seconds
 * each on a busy CI runner.
 *
 * Source maps are linked, not inline. Text goes out gzip-compressed to a browser that asks, and
 * content-hashed chunks are cached as immutable (`transfer.ts`, #958).
 *
 * Extend it by passing `routes` (and `entries` for another page script) to `startServer`, or
 * by adding to `builtInRoutes` in `routes.ts`.
 */
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { networkInterfaces } from 'node:os';
import { extname, join, relative, resolve, sep } from 'node:path';
import { context, type BuildContext, type BuildOptions } from 'esbuild';
import { REPO_ROOT } from './fixtures.ts';
import { listenUrls } from './listen.ts';
import { createEventHub, watchSources, type ReloadEvent, type SourceWatcher } from './live.ts';
import { builtInRoutes, type Route } from './routes.ts';
import { IMMUTABLE, REVALIDATE, sendServed, servedFile, type ServedFile } from './transfer.ts';

export type { ReloadEvent } from './live.ts';

export type { Route } from './routes.ts';

const WWW = join(import.meta.dirname, '..', 'www');
const BROWSER = join(import.meta.dirname, 'browser');
/** Where each build's content-hashed chunks are served. */
const PAGE_CHUNKS = '/build/chunks/';
const MERMAID_CHUNKS = '/chunks/mermaid.esm/';

export interface WatchOptions {
  /** Extra files or directories to watch (e.g. the explorer's `.mmd` root). */
  readonly paths?: readonly string[];
  /** Default 100 ms, as v12. */
  readonly debounceMs?: number;
}

export interface ServerOptions {
  /** Extra routes, tried after the built-in ones. */
  readonly routes?: readonly Route[];
  /** Extra esbuild entry points (output name → source file), served as `/build/<name>.js`. */
  readonly entries?: Readonly<Record<string, string>>;
  /** The interface to bind. Default: all interfaces. */
  readonly host?: string;
  /**
   * Watch the workspace sources and rebuild on change. Default off (the specs that don't
   * need it); both CLIs turn it on.
   */
  readonly watch?: boolean | WatchOptions;
  /**
   * The rebuild hook: runs on every rebuild, alongside the built-in contexts and before the
   * `/events` broadcast, with the changed paths (repo-relative, posix). A throw is reported
   * and the broadcast still goes out.
   */
  readonly onRebuild?: (paths: readonly string[]) => void | Promise<void>;
  /**
   * The entry bundled as `/mermaid.esm.mjs`. Default: `browser/mermaid.ts` (mermaid plus
   * plugin-interactions). The specs point it at a fixture module in a temp directory.
   */
  readonly bundleEntry?: string;
  /**
   * GET pathnames any origin may read (`access-control-allow-origin: *`): exact, or every
   * pathname below one that ends in `/`. For pages in a sandboxed iframe (an opaque origin),
   * such as the Compare panes. Default: none.
   */
  readonly cors?: readonly string[];
}

export interface DevServer {
  /** `http://localhost:<port>`, for local clients. */
  readonly url: string;
  readonly port: number;
  /** The bound socket address (`::` or `0.0.0.0` when listening on all interfaces). */
  readonly address: AddressInfo;
  /** Every URL it answers on, one per interface address, read at startup. */
  readonly urls: readonly string[];
  /**
   * Rebuild everything, run `onRebuild`, then broadcast `paths` on `/events`: what the watcher
   * does after a change. Rebuilds run one at a time.
   */
  rebuild(paths?: readonly string[]): Promise<void>;
  close(): Promise<void>;
}

export const matches = (route: Route, method: string, pathname: string): boolean =>
  (route.method === undefined || route.method === method) &&
  (route.prefix ? pathname.startsWith(route.path) : pathname === route.path);

function fail(res: ServerResponse, error: unknown): void {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  res.writeHead(500, { 'content-type': 'text/plain' });
  res.end(error instanceof Error ? error.message : String(error));
}

const report = (what: string, error: unknown): void => {
  process.stderr.write(
    `[dev] ${what}: ${error instanceof Error ? error.message : String(error)}\n`
  );
};

const shared: BuildOptions = {
  // Served from memory; nothing is written to disk.
  write: false,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  conditions: ['mermaid-source'],
  // Linked: a browser fetches a map only when its devtools are open.
  sourcemap: 'linked',
  logLevel: 'warning',
};

/** A context built in memory, its output served by pathname (its path below `www/`). */
interface MemoryBuild {
  /** Builds again. A failure is reported and kept in `error`; the last files stay served. */
  build(): Promise<void>;
  file(pathname: string): ServedFile | undefined;
  readonly error: string | undefined;
}

/** `chunks` is the pathname prefix of its content-hashed files, cached as immutable. */
function memoryBuild(ctx: BuildContext, what: string, chunks: string): MemoryBuild {
  // The previous build's files stay, so a page that loaded that build can still fetch the
  // chunks it has not used yet; its entry is replaced.
  let files = new Map<string, ServedFile>();
  let lastBuild = new Map<string, ServedFile>();
  let error: string | undefined;
  return {
    async build() {
      try {
        const result = await ctx.rebuild();
        const built = new Map<string, ServedFile>();
        for (const out of result.outputFiles ?? []) {
          const pathname = '/' + relative(WWW, out.path).split(sep).join('/');
          const type = pathname.endsWith('.map') ? 'application/json' : 'text/javascript';
          const cache = pathname.startsWith(chunks) && !pathname.endsWith('.map');
          built.set(pathname, servedFile(type, out.contents, cache ? IMMUTABLE : REVALIDATE));
        }
        files = new Map([...lastBuild, ...built]);
        lastBuild = built;
        error = undefined;
      } catch (caught) {
        error = caught instanceof Error ? caught.message : String(caught);
        report(`${what} build failed`, caught);
      }
    },
    file: (pathname) => files.get(pathname),
    get error() {
      return error;
    },
  };
}

/**
 * Sends a built file; false when there is none. While the last build failed, an entry (not a
 * chunk under `chunks`, not a map) answers 500 with the error, so the page shows why instead
 * of running stale code.
 */
async function sendBuilt(
  req: IncomingMessage,
  res: ServerResponse,
  built: MemoryBuild,
  pathname: string,
  chunks: string
): Promise<boolean> {
  const entry = !pathname.startsWith(chunks) && !pathname.endsWith('.map');
  if (entry && built.error !== undefined) {
    res.writeHead(500, { 'content-type': 'text/plain' });
    res.end(built.error);
    return true;
  }
  const file = built.file(pathname);
  if (!file) return false;
  await sendServed(req, res, file);
  return true;
}

const STATIC_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};

/** A file under `www/`, read on each request so an edit shows on reload; a folder's index.html. */
async function sendStatic(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string
): Promise<void> {
  const file = resolve(WWW, `.${pathname.endsWith('/') ? `${pathname}index.html` : pathname}`);
  const body = file.startsWith(WWW + sep) ? await readFile(file).catch(() => undefined) : undefined;
  if (!body) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
    return;
  }
  const type = STATIC_TYPES[extname(file)] ?? 'application/octet-stream';
  await sendServed(req, res, servedFile(type, body, REVALIDATE));
}

export async function startServer(port: number, options: ServerOptions = {}): Promise<DevServer> {
  const ctx = await context({
    ...shared,
    entryPoints: {
      viewer: join(BROWSER, 'viewer.ts'),
      reload: join(BROWSER, 'reload.ts'),
      ...options.entries,
    },
    outdir: join(WWW, 'build'),
    splitting: true,
    // Under one folder, so their content-hashed names can be cached as immutable.
    chunkNames: 'chunks/[name]-[hash]',
  });
  const page = memoryBuild(ctx, 'page', PAGE_CHUNKS);

  // mermaid + plugin-interactions, split like production: the entry, and its chunks under
  // `chunks/mermaid.esm/`. Stage timing (`@mermaid-js/core/timing`) is on in this bundle only,
  // for the Profile tab; the production bundles never define the flag, so theirs stays off.
  // Split or not, the bundle holds one copy of core.
  const mermaidCtx = await context({
    ...shared,
    entryPoints: { 'mermaid.esm': options.bundleEntry ?? join(BROWSER, 'mermaid.ts') },
    outdir: WWW,
    splitting: true,
    chunkNames: 'chunks/mermaid.esm/[name]-[hash]',
    outExtension: { '.js': '.mjs' },
    define: { __MERMAID_BENCH__: 'true' },
  });
  const mermaid = memoryBuild(mermaidCtx, 'mermaid', MERMAID_CHUNKS);
  await Promise.all([page.build(), mermaid.build()]);
  const serveMermaid: Route['handle'] = async (req, res, url) => {
    if (await sendBuilt(req, res, mermaid, url.pathname, MERMAID_CHUNKS)) return;
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  };
  // Anything no route takes: the page build, then `www/`.
  const servePage: Route['handle'] = async (req, res, url) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD' });
      res.end();
      return;
    }
    if (await sendBuilt(req, res, page, url.pathname, PAGE_CHUNKS)) return;
    await sendStatic(req, res, url.pathname);
  };

  const hub = createEventHub();
  const own: Route[] = [
    hub.route,
    // The entry and its map (`/mermaid.esm.mjs.map`), and its chunks.
    { path: '/mermaid.esm.mjs', prefix: true, method: 'GET', handle: serveMermaid },
    { path: MERMAID_CHUNKS, prefix: true, method: 'GET', handle: serveMermaid },
    {
      path: '/dev/reload.js',
      method: 'GET',
      handle: (req, res, url) => servePage(req, res, new URL('/build/reload.js', url)),
    },
  ];
  const routes = [...builtInRoutes, ...own, ...(options.routes ?? [])];

  let queue = Promise.resolve();
  const runRebuild = async (paths: readonly string[]): Promise<void> => {
    await Promise.all([
      page.build(),
      mermaid.build(),
      Promise.resolve()
        .then(() => options.onRebuild?.(paths))
        .catch((error: unknown) => report('onRebuild failed', error)),
    ]);
    const event: ReloadEvent = { time: Date.now(), paths };
    hub.broadcast(event);
  };
  const rebuild = (paths: readonly string[] = []): Promise<void> =>
    (queue = queue.then(() => runRebuild(paths)));

  const watchOptions = options.watch === true ? {} : options.watch;
  const watcher: SourceWatcher | undefined = watchOptions
    ? await watchSources(
        REPO_ROOT,
        watchOptions.paths ?? [],
        watchOptions.debounceMs ?? 100,
        (paths) => void rebuild(paths)
      )
    : undefined;

  const cors = options.cors ?? [];
  const corsAllowed = (pathname: string): boolean =>
    cors.some((p) => (p.endsWith('/') ? pathname.startsWith(p) : pathname === p));

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (req.method === 'GET' && corsAllowed(url.pathname)) {
      res.setHeader('access-control-allow-origin', '*');
    }
    const route = routes.find((r) => matches(r, req.method ?? 'GET', url.pathname));
    try {
      const handled = route ? route.handle(req, res, url) : servePage(req, res, url);
      void Promise.resolve(handled).catch((error: unknown) => fail(res, error));
    } catch (error) {
      fail(res, error);
    }
  });
  await new Promise<void>((done, reject) => {
    server.once('error', reject);
    server.listen(port, options.host, done);
  });
  const address = server.address() as AddressInfo;
  return {
    url: `http://localhost:${address.port}`,
    port: address.port,
    address,
    urls: listenUrls(address, networkInterfaces()),
    rebuild,
    async close() {
      await watcher?.close();
      const closed = new Promise<void>((done) => {
        server.close(() => done());
      });
      server.closeAllConnections();
      await closed;
      await queue;
      await Promise.all([ctx.dispose(), mermaidCtx.dispose()]);
    },
  };
}
