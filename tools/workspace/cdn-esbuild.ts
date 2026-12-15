/**
 * Shared esbuild CDN bundler helpers used by `packages/mermaid/scripts/cdn-build.ts` and
 * `packages/mermaid-max/scripts/cdn-build.ts` (D313, D912, D915):
 *
 * - Pass 1 (`lazyTargets`): discovers every dynamically imported module and its importer.
 * - Stable chunk naming (`chunkName`) and `cdnBase` URL rewriting (`cdnImports`, R-PLUG-7).
 * - Two-pass stable core chunking (`buildLazyEsmPair`, D313) emitting minified + plain ESM sets.
 * - File inventory, gzip-9 closure size measurement (`filesOf`, `closureGzip`), and relative-import
 *   verification (`assertNoRelativeLazy`).
 */
import { mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build, type BuildOptions, type BuildResult, type Metafile, type Plugin } from 'esbuild';
import {
  stableCorePlan,
  stableCorePlugin,
  staticClosure,
  type StableCorePlan,
} from '../../packages/bench/src/stable-chunks.ts';

export const REPO_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PACKAGES_DIR = join(REPO_DIR, 'packages');
const DEFAULT_CDN_BASE_MODULE = join(PACKAGES_DIR, 'mermaid-base/src/cdn-base.ts');

const CDN_URL = '__mermaidCdnUrl';
const CDN_DIAGRAM = '__mermaidCdnDiagram';
// The final, hashed chunk names are only known after esbuild has finished splitting.
const DEPENDENCIES = '__MERMAID_DIAGRAM_IMPORTS__';

/** A lazy import's dynamic `import('…')` in source text (single or double quotes). */
const DYNAMIC_IMPORT = /\bimport\((['"])([^'"]+)\1\)/g;

export interface CdnFile {
  /** Path relative to the output directory, `/`-separated. */
  readonly path: string;
  readonly gzip: number;
  /** Files it imports statically, relative to the output directory. */
  readonly imports: readonly string[];
  /** Files it imports lazily through a relative URL (the build fails on any). */
  readonly lazy: readonly string[];
  /** Source module (repo-relative) of an entry or a named chunk. */
  readonly entryPoint?: string;
}

export const toPosix = (p: string): string => p.split(sep).join('/');

/** Shared esbuild options for browser CDN bundles (no source maps, D915). */
export const CDN_COMMON_OPTIONS: BuildOptions = {
  bundle: true,
  platform: 'browser',
  target: 'es2022',
  minify: true,
  metafile: true,
  write: false,
  logLevel: 'silent',
  absWorkingDir: PACKAGES_DIR,
  // Workspace packages bundle from their TypeScript sources, as the bench and tests do.
  conditions: ['mermaid-source'],
  // A browser-only build: the error hint drops what only Node can use (errors.ts).
  define: { __MERMAID_BENCH__: 'false', __MERMAID_BROWSER__: 'true' },
  legalComments: 'none',
};

/** Which workspace package a real path belongs to: `{ name, dir }`, by its package.json. */
function packageOf(
  file: string,
  cache?: Map<string, string>
): { name: string; dir: string } | undefined {
  const rel = relative(PACKAGES_DIR, file);
  if (rel.startsWith('..')) return undefined;
  const dir = join(PACKAGES_DIR, rel.split(sep)[0]!);
  let name = cache?.get(dir);
  if (name === undefined) {
    name = (JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { name: string }).name;
    cache?.set(dir, name);
  }
  return { name, dir };
}

/**
 * The stable chunk name of a lazily imported module:
 * - workspace modules: `<prefix>/<package>-<path in src>` (or `<prefix>/<package>` for `src/index`)
 * - when `allowVendor` is true, `node_modules` modules: `<prefix>/vendor-<sanitized path>`
 */
export function chunkName(
  file: string,
  prefix: string,
  options: {
    readonly allowVendor?: boolean;
    readonly label?: string;
    readonly cache?: Map<string, string>;
  } = {}
): string {
  const pkg = packageOf(file, options.cache);
  if (pkg) {
    const inSrc = toPosix(relative(join(pkg.dir, 'src'), file)).replace(/\.[cm]?[jt]s$/, '');
    const short = pkg.dir.slice(PACKAGES_DIR.length + 1);
    return `${prefix}/${inSrc === 'index' ? short : `${short}-${inSrc.replaceAll('/', '-')}`}`;
  }
  if (options.allowVendor) {
    const posix = toPosix(file);
    const marker = '/node_modules/';
    const at = posix.lastIndexOf(marker);
    if (at >= 0) {
      const rest = posix
        .slice(at + marker.length)
        .replace(/\.[cm]?[jt]s$/, '')
        .replaceAll('@', '')
        .replaceAll(/[^a-zA-Z0-9_-]+/g, '-');
      return `${prefix}/vendor-${rest}`;
    }
  }
  const tag = options.label ?? 'cdn build';
  throw new Error(`${tag}: lazy import outside the workspace packages: ${file}`);
}

/** Pass 1: the source modules `entry` imports lazily, found by a plain split build. */
export async function lazyTargets(options: {
  readonly entry: string;
  readonly outdir: string;
  readonly plugins?: readonly Plugin[];
}): Promise<{ targets: string[]; importers: Set<string> }> {
  const result = await build({
    ...CDN_COMMON_OPTIONS,
    minify: false,
    entryPoints: [options.entry],
    outdir: options.outdir,
    format: 'esm',
    splitting: true,
    ...(options.plugins ? { plugins: [...options.plugins] } : {}),
  });
  const targets = new Set<string>();
  const importers = new Set<string>();
  for (const [input, info] of Object.entries(result.metafile!.inputs)) {
    for (const imp of info.imports) {
      if (imp.kind !== 'dynamic-import') continue;
      importers.add(realpathSync(resolve(PACKAGES_DIR, input)));
      targets.add(realpathSync(resolve(PACKAGES_DIR, imp.path)));
    }
  }
  return { targets: [...targets], importers };
}

/**
 * Rewrites each lazy import in `importers` to load `<chunk>.mjs` from `cdnBase`. An importer
 * that `plan` anchors (D313) gets its anchoring imports here too.
 */
function cdnImports(options: {
  readonly importers: ReadonlySet<string>;
  readonly names: ReadonlyMap<string, string>;
  readonly cdnBaseModule: string;
  readonly pluginName: string;
  readonly label: string;
  readonly plan?: StableCorePlan;
}): Plugin {
  const { importers, names, cdnBaseModule, pluginName, label, plan } = options;
  return {
    name: pluginName,
    setup(b) {
      b.onLoad({ filter: /\.[cm]?[jt]s$/ }, async (args) => {
        const file = realpathSync(args.path);
        if (!importers.has(file)) return undefined;
        const source = readFileSync(file, 'utf8');
        const urls = new Map<string, string>();
        for (const [, , spec] of source.matchAll(DYNAMIC_IMPORT)) {
          if (urls.has(spec!)) continue;
          const r = await b.resolve(spec!, { kind: 'dynamic-import', resolveDir: dirname(file) });
          const name = r.path ? names.get(realpathSync(r.path)) : undefined;
          if (!name) throw new Error(`${label}: cannot name the lazy import "${spec}" in ${file}`);
          urls.set(spec!, `${name}.mjs`);
        }
        // A diagram's dependencies can start with the diagram itself, saving one round trip.
        const rewritten = source.replace(DYNAMIC_IMPORT, (_m, _q, spec: string) => {
          const path = urls.get(spec)!;
          const url = `${CDN_URL}(${JSON.stringify(path)})`;
          if (!/^@mermaid-js\/diagram-[\w-]+$/.test(spec)) return `import(${url})`;
          return `${CDN_DIAGRAM}(${url}, "${DEPENDENCIES}${path}")`;
        });
        // The import goes last (imports hoist).
        const contents =
          rewritten +
          `\nimport { cdnUrl as ${CDN_URL}, importDiagram as ${CDN_DIAGRAM} } from ${JSON.stringify(cdnBaseModule)};\n`;
        return {
          contents: plan ? plan.anchor(file, contents) : contents,
          loader: file.endsWith('.ts') ? 'ts' : 'js',
          resolveDir: dirname(file),
        };
      });
    },
  };
}

interface EsmBuildSpec {
  readonly entry: string;
  readonly outFile: string;
  readonly outdir: string;
  readonly importers: ReadonlySet<string>;
  readonly names: ReadonlyMap<string, string>;
  readonly chunkNames: string;
  readonly minify: boolean;
  readonly cdnBaseModule: string;
  readonly pluginName: string;
  readonly label: string;
  readonly extraPlugins?: readonly Plugin[];
  readonly plan?: StableCorePlan;
}

function esmOptions(spec: EsmBuildSpec): BuildOptions {
  return {
    ...CDN_COMMON_OPTIONS,
    minify: spec.minify,
    entryPoints: [
      { in: spec.entry, out: spec.outFile.replace(/\.mjs$/, '') },
      ...[...spec.names].map(([file, out]) => ({ in: file, out })),
    ],
    outdir: spec.outdir,
    format: 'esm',
    splitting: true,
    outExtension: { '.js': '.mjs' },
    chunkNames: spec.chunkNames,
    plugins: [
      ...(spec.extraPlugins ?? []),
      cdnImports({
        importers: spec.importers,
        names: spec.names,
        cdnBaseModule: spec.cdnBaseModule,
        pluginName: spec.pluginName,
        label: spec.label,
        plan: spec.plan,
      }),
      ...(spec.plan ? [stableCorePlugin(spec.plan)] : []),
    ],
  };
}

export interface LazyEsmPairSpec {
  readonly entry: string;
  readonly minOutFile: string;
  readonly plainOutFile: string;
  readonly outdir: string;
  readonly importers: ReadonlySet<string>;
  readonly minNames: ReadonlyMap<string, string>;
  readonly plainNames: ReadonlyMap<string, string>;
  readonly anchorGroups: readonly (readonly string[])[];
  readonly cdnBaseModule?: string;
  readonly pluginName: string;
  readonly label: string;
  readonly extraPlugins?: readonly Plugin[];
}

/**
 * Computes the D313 stable core chunk plan and produces the minified and non-minified lazy ESM
 * build results in parallel.
 */
export async function buildLazyEsmPair(
  spec: LazyEsmPairSpec
): Promise<readonly [BuildResult, BuildResult]> {
  const shared = {
    entry: spec.entry,
    outdir: spec.outdir,
    importers: spec.importers,
    cdnBaseModule: spec.cdnBaseModule ?? DEFAULT_CDN_BASE_MODULE,
    pluginName: spec.pluginName,
    label: spec.label,
    extraPlugins: spec.extraPlugins,
  };
  const plan = stableCorePlan(
    (
      await build(
        esmOptions({
          ...shared,
          outFile: spec.minOutFile,
          names: spec.minNames,
          chunkNames: 'chunks/[name]-[hash]',
          minify: false,
        })
      )
    ).metafile!,
    PACKAGES_DIR,
    spec.entry,
    spec.anchorGroups
  );
  return Promise.all([
    build(
      esmOptions({
        ...shared,
        outFile: spec.minOutFile,
        names: spec.minNames,
        chunkNames: 'chunks/[name]-[hash]',
        minify: true,
        plan,
      })
    ),
    build(
      esmOptions({
        ...shared,
        outFile: spec.plainOutFile,
        names: spec.plainNames,
        chunkNames: 'chunks/esm/[name]-[hash]',
        minify: false,
        plan,
      })
    ),
  ]);
}

/**
 * Fill the registry's dependency lists in the named ESM entry only. Everything else, including
 * every content-addressed file, stays byte-for-byte as esbuild emitted it. Only static imports
 * outside the initial closure are needed. Never follow a diagram's optional dynamic imports.
 */
function diagramImports(result: BuildResult, outdir: string, entry: string, code: string): string {
  const meta = result.metafile!;
  const key = (path: string) => toPosix(relative(PACKAGES_DIR, join(outdir, path)));
  const initial = new Set(staticClosure(meta, key(entry)));
  return code.replace(new RegExp(`"${DEPENDENCIES}([^"]+)"`, 'g'), (_, path: string) => {
    const root = key(path);
    if (!meta.outputs[root]) throw new Error(`Missing diagram chunk ${path}`);
    const imports = staticClosure(meta, root)
      .slice(1)
      .filter((file) => !initial.has(file));
    const deps = JSON.stringify(imports.map((file) => toPosix(relative(dirname(root), file))));
    // Only graph plugins import graphLayout in plugin.ts. C4 calls layered directly from
    // its layout code, so it never needs the registry fallback on a mirror (D163).
    const source = meta.outputs[root].entryPoint!;
    const plugin = meta.inputs[toPosix(join(dirname(source), 'plugin.ts'))];
    const graph = plugin?.imports.some((i) => i.original === '@mermaid-js/core/layout');
    return graph ? `${deps},["mermaid-base-layered.mjs"]` : deps;
  });
}

/** Writes every build result into `outdir` (clearing `chunks/` first) and returns written buffers. */
export function writeCdnOutputs(
  results: readonly BuildResult[],
  outdir: string,
  bannerFor?: (relPath: string) => string | undefined
): Map<string, Buffer> {
  rmSync(join(outdir, 'chunks'), { recursive: true, force: true });
  const written = new Map<string, Buffer>();
  for (const res of results) {
    for (const f of res.outputFiles!) {
      const relPath = toPosix(relative(outdir, f.path));
      const banner = bannerFor?.(relPath);
      const raw =
        relPath.endsWith('.mjs') && !relPath.includes('/')
          ? Buffer.from(diagramImports(res, outdir, relPath, f.text))
          : Buffer.from(f.contents);
      const bytes = banner ? Buffer.concat([Buffer.from(`${banner}\n`, 'utf8'), raw]) : raw;
      mkdirSync(dirname(f.path), { recursive: true });
      writeFileSync(f.path, bytes);
      written.set(relPath, bytes);
    }
  }
  return written;
}

/** Extracts the `CdnFile` inventory of an esbuild metafile against `written` buffers. */
export function filesOf(
  meta: Metafile,
  outdir: string,
  written: ReadonlyMap<string, Buffer>
): CdnFile[] {
  const rel = (p: string): string => toPosix(relative(outdir, resolve(PACKAGES_DIR, p)));
  return Object.entries(meta.outputs).map(([p, o]) => {
    const path = rel(p);
    let cachedGzip: number | undefined;
    return {
      path,
      get gzip(): number {
        cachedGzip ??= gzipSync(written.get(path)!, { level: 9 }).length;
        return cachedGzip;
      },
      imports: o.imports.filter((i) => i.kind === 'import-statement').map((i) => rel(i.path)),
      lazy: o.imports
        .filter((i) => i.kind === 'dynamic-import' && !i.external)
        .map((i) => rel(i.path)),
      ...(o.entryPoint !== undefined && {
        entryPoint: toPosix(relative(REPO_DIR, resolve(PACKAGES_DIR, o.entryPoint))),
      }),
    };
  });
}

/** Total gzip bytes of `root` and the files it imports statically. */
export function closureGzip(files: readonly CdnFile[], root: string): number {
  const seen = new Set<string>();
  const visit = (path: string): void => {
    if (seen.has(path)) return;
    seen.add(path);
    for (const i of files.find((f) => f.path === path)?.imports ?? []) visit(i);
  };
  visit(root);
  return [...seen].reduce((n, p) => n + (files.find((f) => f.path === p)?.gzip ?? 0), 0);
}

/** Fails the build if any output file retains a relative dynamic import (R-PLUG-7). */
export function assertNoRelativeLazy(files: readonly CdnFile[], label: string): void {
  const relative_ = files.filter((f) => f.lazy.length > 0).map((f) => f.path);
  if (relative_.length > 0)
    throw new Error(`${label}: relative lazy imports left in ${relative_.join(', ')}`);
}

export const formatKb = (bytes: number): string => `${(bytes / 1024).toFixed(1)} KB`;

/** Runs `buildCdn` and prints `summarize(out)` when `metaUrl` is invoked as a CLI script. */
export async function runCdnBuildCli<T>(
  metaUrl: string,
  buildCdn: (outdir?: string) => Promise<T>,
  summarize: (out: T) => string
): Promise<void> {
  if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(metaUrl)) {
    const out = await buildCdn(process.argv[2] ? resolve(process.argv[2]) : undefined);
    console.log(summarize(out));
  }
}
