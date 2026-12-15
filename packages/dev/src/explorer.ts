/**
 * The Dev Explorer's server side (#58; v12 `.esbuild/server.ts:250-267, 364-569`): the page at
 * `/dev/`, its script (`/build/explorer.js`), the vendored Shoelace theme and icons, and the
 * file API over the explorer root.
 *
 * - `GET /dev/api/files?path=<dir>` → `{ root, path, entries: [{ name, kind, path }] }`: folders
 *   first, then `.mmd` files. A folder is listed only when some `.mmd` lies below it. At the top
 *   level only `folders()` are listed (by default, for the checkout: `DEFAULT_EXPLORER_FOLDERS`),
 *   and nothing in another top-level folder can be listed, read or written.
 * - `GET /dev/api/file?path=<file.mmd>` → the text; `PUT` overwrites an existing file; `POST`
 *   creates one (starter text when the body is empty) and answers 409 if it exists.
 *
 * Writes need `X-Mermaid-Dev: 1` and a same-origin (or no) `Origin`, else 403; a body over
 * `MAX_BODY_BYTES` is a 413. Every path is relative to the root; anything that resolves outside it, or isn't `.mmd`, is a
 * 400. `root` in the listing is how `/events` reports paths below it (repo-relative posix, or
 * absolute outside the checkout), so the page can match a change to the open file.
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { REPO_ROOT } from './fixtures.ts';
import { readBody, sendFile, type Route } from './routes.ts';
import type { ServerOptions } from './server.ts';
import { versionsRoute } from './versions.ts';

/** The default explorer root: the checkout, showing only `DEFAULT_EXPLORER_FOLDERS`. */
export const DEFAULT_EXPLORER_ROOT = REPO_ROOT;
/** The checkout's diagram folders: the dev diagrams and the e2e fixtures (`e2e/diagrams`). */
export const DEFAULT_EXPLORER_FOLDERS: readonly string[] = ['dev-diagrams', 'e2e'];
export const EXPLORER_ENTRY = join(import.meta.dirname, 'browser', 'explorer', 'app.ts');
/** The Compare tab's iframe script (`www/dev/compare-pane.html` loads `/build/compare-pane.js`). */
export const COMPARE_PANE_ENTRY = join(import.meta.dirname, 'browser', 'compare-pane.ts');

/** What a Compare pane loads from this server: its script, the dev bundle, its chunks, fonts. */
export const COMPARE_PANE_FILES: readonly string[] = [
  '/build/compare-pane.js',
  '/mermaid.esm.mjs',
  '/chunks/mermaid.esm/',
  '/fonts/',
];

/** Written by a `POST` with an empty body (v12's starter). */
export const NEW_DIAGRAM = 'flowchart TD\n  A[Start] --> B[End]\n';

// `dist/`; resolved through a theme file, the package exports no `require` entry point.
const SHOELACE = dirname(
  dirname(createRequire(import.meta.url).resolve('@shoelace-style/shoelace/dist/themes/dark.css'))
);

/** `MERMAID_DEV_EXPLORER_ROOT` (relative to the checkout), else the checkout. */
export function resolveExplorerRoot(env: Readonly<Record<string, string | undefined>>): string {
  const override = env.MERMAID_DEV_EXPLORER_ROOT?.trim();
  return override ? resolve(REPO_ROOT, override) : DEFAULT_EXPLORER_ROOT;
}

export interface ExplorerOptions {
  /**
   * The top-level folders to list, and the only ones the API reaches into. Default: those of
   * `DEFAULT_EXPLORER_FOLDERS` that exist for the checkout, every folder for any other root.
   */
  readonly folders?: () => readonly string[];
}

export interface ExplorerEntry {
  readonly name: string;
  readonly kind: 'dir' | 'file';
  /** Relative to the root, posix. */
  readonly path: string;
}

const posix = (p: string): string => p.split(sep).join('/');

/** `relative()` left the base: `..` or `../…` (a name like `..notes.mmd` stays inside). */
const escapes = (rel: string): boolean =>
  rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel);

/**
 * Writes come only from the explorer page: they carry `X-Mermaid-Dev: 1` (a custom header, so
 * a cross-site browser request needs a CORS preflight, which is never granted) and, when the
 * browser sends an `Origin`, it names the host the request reached. The page may be on another
 * machine (over a VPN or the LAN), so the check is same-origin, not localhost.
 */
export const WRITE_HEADER = 'x-mermaid-dev';

function sameOriginWrite(req: IncomingMessage): boolean {
  if (req.headers[WRITE_HEADER] !== '1') return false;
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

class BadPath extends Error {}

/** v12's guard: resolve below `root`, refuse NUL and anything that escapes it. */
export function resolveWithin(
  root: string,
  requested: string | null
): { abs: string; rel: string } {
  const raw = requested ?? '';
  if (raw.includes('\0')) throw new BadPath('Invalid path');
  const abs = resolve(root, raw.replaceAll('\\', '/').replace(/^\/+/, ''));
  const rel = relative(root, abs);
  if (escapes(rel)) throw new BadPath('Path escapes the explorer root');
  return { abs, rel: posix(rel) };
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

const refuse = (res: ServerResponse, error: string): void => json(res, 400, { error });
const forbid = (res: ServerResponse): void =>
  json(res, 403, { error: 'Writes are accepted only from the explorer page' });

/** Where `/events` reports files below `root`: repo-relative posix, or absolute outside. */
function eventRoot(root: string): string {
  const rel = relative(REPO_ROOT, root);
  return escapes(rel) ? posix(root) : posix(rel);
}

const byName = (a: string, b: string): number =>
  a.localeCompare(b, undefined, { sensitivity: 'base' });

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};

/** The top-level folders `explorerRoutes` lists, or `undefined` for all of them. */
function foldersOf(root: string, options: ExplorerOptions): (() => readonly string[]) | undefined {
  if (options.folders) return options.folders;
  if (root !== DEFAULT_EXPLORER_ROOT) return undefined;
  return () => DEFAULT_EXPLORER_FOLDERS.filter((name) => existsSync(join(root, name)));
}

/** Whether any `.mmd` file lies below `dir`; stops at the first one. */
async function holdsDiagrams(dir: string): Promise<boolean> {
  const listed = await readdir(dir, { withFileTypes: true }).catch(() => []);
  if (listed.some((d) => d.isFile() && d.name.endsWith('.mmd'))) return true;
  for (const d of listed) {
    if (d.isDirectory() && (await holdsDiagrams(join(dir, d.name)))) return true;
  }
  return false;
}

type Folders = (() => readonly string[]) | undefined;
type Within = (requested: string | null) => { abs: string; rel: string };
type MmdTarget = (res: ServerResponse, url: URL) => { abs: string; rel: string } | undefined;

/** `resolveWithin`, refusing a path into a top-level folder that isn't listed. */
function withinFolders(root: string, folders: Folders): Within {
  return (requested) => {
    const target = resolveWithin(root, requested);
    const top = target.rel.split('/')[0]!;
    const nested = target.rel.includes('/') || !target.rel.endsWith('.mmd');
    if (folders && target.rel !== '' && nested && !folders().includes(top)) {
      throw new BadPath('Path is outside the explorer folders');
    }
    return target;
  };
}

/** A `.mmd` path below the root, or a 400 (answered here) and `undefined`. */
function mmdTarget(within: Within): MmdTarget {
  return (res, url) => {
    try {
      const target = within(url.searchParams.get('path'));
      if (!target.abs.endsWith('.mmd')) {
        refuse(res, 'Only .mmd files are allowed');
        return undefined;
      }
      return target;
    } catch {
      refuse(res, 'Invalid path');
      return undefined;
    }
  };
}

const isFile = async (abs: string): Promise<boolean> =>
  (await stat(abs).catch(() => undefined))?.isFile() ?? false;

/** The vendored Shoelace theme and icons. */
function shoelaceRoute(): Route {
  return {
    path: '/dev/vendor/shoelace/',
    prefix: true,
    method: 'GET',
    handle: (_req, res, url) => {
      const rel = decodeURIComponent(url.pathname.slice('/dev/vendor/shoelace/'.length));
      let abs: string;
      try {
        abs = resolveWithin(SHOELACE, rel).abs;
      } catch {
        abs = '';
      }
      const type = CONTENT_TYPES[extname(abs)];
      if (!abs || !type) {
        res.writeHead(404);
        res.end();
        return;
      }
      sendFile(res, abs, type);
    },
  };
}

/** `GET /dev/api/files`: the listing of one folder. */
function filesRoute(root: string, folders: Folders, within: Within): Route {
  return {
    path: '/dev/api/files',
    method: 'GET',
    handle: async (_req, res, url) => {
      let dir: { abs: string; rel: string };
      try {
        dir = within(url.searchParams.get('path'));
      } catch {
        refuse(res, 'Invalid path');
        return;
      }
      const listed = await readdir(dir.abs, { withFileTypes: true }).catch(() => undefined);
      if (!listed) {
        refuse(res, 'Not a directory');
        return;
      }
      const allowed = dir.rel === '' && folders ? new Set(folders()) : undefined;
      const entry = (name: string, kind: ExplorerEntry['kind']): ExplorerEntry => ({
        name,
        kind,
        path: dir.rel ? `${dir.rel}/${name}` : name,
      });
      const candidates = listed
        .filter((d) => d.isDirectory() && (!allowed || allowed.has(d.name)))
        .map((d) => d.name);
      const shown = await Promise.all(candidates.map((n) => holdsDiagrams(join(dir.abs, n))));
      const dirs = candidates.filter((_, i) => shown[i]).sort(byName);
      const files = listed
        .filter((d) => d.isFile() && d.name.endsWith('.mmd'))
        .map((d) => d.name)
        .sort(byName);
      json(res, 200, {
        root: eventRoot(root),
        path: dir.rel,
        entries: [...dirs.map((n) => entry(n, 'dir')), ...files.map((n) => entry(n, 'file'))],
      });
    },
  };
}

/** `GET /dev/api/folders`: every directory under the allowed explorer folders, sorted. */
const SKIP_DIRS = new Set(['node_modules']);

async function collectFolders(dir: string, rel: string, out: string[]): Promise<void> {
  const listed = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const dirs = listed
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !SKIP_DIRS.has(d.name))
    .map((d) => d.name)
    .sort(byName);
  for (const name of dirs) {
    const nextRel = rel ? `${rel}/${name}` : name;
    out.push(nextRel);
    await collectFolders(join(dir, name), nextRel, out);
  }
}

function foldersRoute(root: string, folders: Folders): Route {
  return {
    path: '/dev/api/folders',
    method: 'GET',
    handle: async (_req, res) => {
      const result: string[] = [];
      if (folders) {
        for (const top of [...folders()].sort(byName)) {
          const abs = join(root, top);
          if (!existsSync(abs)) continue;
          result.push(top);
          await collectFolders(abs, top, result);
        }
      } else {
        await collectFolders(root, '', result);
      }
      json(res, 200, { root: eventRoot(root), folders: result });
    },
  };
}

/** `GET /dev/api/file`: the text of one `.mmd` file. */
function fileGetRoute(mmd: MmdTarget): Route {
  return {
    path: '/dev/api/file',
    method: 'GET',
    handle: async (_req, res, url) => {
      const target = mmd(res, url);
      if (!target) return;
      if (!(await isFile(target.abs))) {
        refuse(res, 'Not a file');
        return;
      }
      res.writeHead(200, {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
      });
      res.end(await readFile(target.abs, 'utf8'));
    },
  };
}

/** `POST /dev/api/file`: create a `.mmd` file, never overwriting. */
function filePostRoute(mmd: MmdTarget): Route {
  return {
    path: '/dev/api/file',
    method: 'POST',
    handle: async (req, res, url) => {
      if (!sameOriginWrite(req)) return forbid(res);
      const target = mmd(res, url);
      if (!target) return;
      const body = await readBody(req, res);
      if (body === undefined) return;
      const content = body.length > 0 ? body : NEW_DIAGRAM;
      await mkdir(dirname(target.abs), { recursive: true });
      try {
        // `wx`: never overwrite, even if the file appears meanwhile.
        await writeFile(target.abs, content, { encoding: 'utf8', flag: 'wx' });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
          json(res, 409, { error: 'File already exists' });
          return;
        }
        throw error;
      }
      json(res, 201, { path: target.rel, bytes: Buffer.byteLength(content) });
    },
  };
}

/** `PUT /dev/api/file`: overwrite an existing `.mmd` file. */
function filePutRoute(mmd: MmdTarget): Route {
  return {
    path: '/dev/api/file',
    method: 'PUT',
    handle: async (req, res, url) => {
      if (!sameOriginWrite(req)) return forbid(res);
      const target = mmd(res, url);
      if (!target) return;
      if (!(await isFile(target.abs))) {
        refuse(res, 'Not a file');
        return;
      }
      const body = await readBody(req, res);
      if (body === undefined) return;
      await writeFile(target.abs, body, 'utf8');
      json(res, 200, { path: target.rel, bytes: Buffer.byteLength(body) });
    },
  };
}

function explorerRoutes(root: string, options: ExplorerOptions = {}): Route[] {
  const folders = foldersOf(root, options);
  const within = withinFolders(root, folders);
  const mmd = mmdTarget(within);
  return [
    {
      path: '/dev',
      handle: (_req, res) => {
        res.writeHead(302, { location: '/dev/' });
        res.end();
      },
    },
    shoelaceRoute(),
    {
      // No CORS preflight is ever granted, so a cross-site page can't send the write header.
      path: '/dev/api/',
      prefix: true,
      method: 'OPTIONS',
      handle: (_req, res) => forbid(res),
    },
    filesRoute(root, folders, within),
    foldersRoute(root, folders),
    fileGetRoute(mmd),
    filePostRoute(mmd),
    filePutRoute(mmd),
  ];
}

/**
 * Everything the explorer adds to `startServer`: its routes, the Compare panes' CORS files (plus the Compare tab's
 * `/dev/api/versions`), its page scripts and a watch on the root (a `.mmd` change rebuilds and reaches the page on `/events`).
 */
export function explorerServerOptions(
  root: string,
  options: ExplorerOptions = {}
): Pick<ServerOptions, 'routes' | 'entries' | 'watch' | 'cors'> {
  // Only the listed folders: watching the whole checkout would include node_modules.
  const folders = foldersOf(root, options);
  return {
    routes: [...explorerRoutes(root, options), versionsRoute()],
    entries: { explorer: EXPLORER_ENTRY, 'compare-pane': COMPARE_PANE_ENTRY },
    watch: { paths: folders ? folders().map((name) => join(root, name)) : [root] },
    // The Compare panes run in `sandbox="allow-scripts"` iframes (an opaque origin, so the npm
    // code there can't use the file API); these are the only files they load from here.
    cors: COMPARE_PANE_FILES,
  };
}
