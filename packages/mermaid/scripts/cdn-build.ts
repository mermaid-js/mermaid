/**
 * The standard CDN build (D911, amending D162; D163), run by `mermaid`'s `build` script after `tsc`:
 *
 * - `dist/mermaid.esm.min.mjs`: `src/cdn.ts` as minified lazy ESM. Every module `mermaid` imports
 *   lazily (each diagram package, its `ascii` entry, the text backend, the theme specs) is its
 *   own file under `dist/chunks/` with a stable name (`diagram-flowchart.mjs`,
 *   `core-theme-specs-dark.mjs`); code they share is split into hashed `chunks/chunk-*.mjs`.
 *   Each diagram's `language` entry is built there too, for editors loading from a CDN.
 * - `dist/mermaid.esm.mjs`: non-minified lazy ESM with its own non-minified chunks under `dist/chunks/esm/`.
 * - `dist/mermaid.min.js` and `dist/mermaid.js`: `src/cdn-iife.ts` as self-contained classic IIFE
 *   files (minified and non-minified) bundling every first-party diagram type with third-party
 *   licence notices inline and loading nothing later.
 * - `dist/mermaid.core.mjs`: thin ESM re-export of `./index.js` for bundler consumers.
 *
 * Lazy imports in the ESM builds load against `cdnBase` (R-PLUG-7): before bundling, every
 * `import('…')` in the sources is rewritten to `import(cdnUrl("<chunk>.mjs"))`, with `cdnUrl` from
 * `src/cdn-base.ts` (one module per build, so the base is never page-wide). `cdn.ts` sets the
 * base (by default, the directory of the ESM file) and `initialize({ cdnBase })` changes it. A
 * lazy import the build cannot name fails the build, so nothing loads relative to a URL the
 * integrator did not choose.
 *
 * Core's shared modules are one chunk, whichever diagrams exist and whatever core subpaths each
 * imports (D313; `packages/bench/src/stable-chunks.ts`, which the bench's size measurement uses
 * too). A first pass finds them; the build then anchors every lazy import target to all of them,
 * and every `language` entry to those of them that some `language` entry already uses.
 *
 * No source maps are emitted (D914, mermaid-js/mermaid-v13#1718).
 *
 * Node only: a build tool outside `src`, never part of the published modules.
 */
import { mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build, type BuildOptions, type Metafile, type Plugin } from 'esbuild';
import {
  stableCorePlan,
  stableCorePlugin,
  type StableCorePlan,
} from '../../bench/src/stable-chunks.ts';

const PACKAGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGES_DIR = resolve(PACKAGE_DIR, '..');
const REPO_DIR = resolve(PACKAGES_DIR, '..');

export const ESM_FILE = 'mermaid.esm.min.mjs';
export const ESM_PLAIN_FILE = 'mermaid.esm.mjs';
export const IIFE_FILE = 'mermaid.min.js';
export const IIFE_PLAIN_FILE = 'mermaid.js';
export const CORE_FILE = 'mermaid.core.mjs';

/** The module the rewritten lazy imports take their URLs from; `cdn.ts` sets its base. */
const CDN_BASE_MODULE = join(PACKAGE_DIR, 'src/cdn-base.ts');
const CDN_URL = '__mermaidCdnUrl';

/** A lazy import's dynamic `import('…')` in source text (single or double quotes). */
const DYNAMIC_IMPORT = /\bimport\((['"])([^'"]+)\1\)/g;

const CORE_REEXPORT = "export * from './index.js';\nexport { default } from './index.js';\n";

export interface CdnFile {
  /** Path relative to the output directory, `/`-separated. */
  readonly path: string;
  readonly gzip: number;
  /** Files it imports statically, relative to the output directory. */
  readonly imports: readonly string[];
  /** Files it imports lazily through a relative URL (the build fails on any). */
  readonly lazy: readonly string[];
  /** Source module (repo-relative) of an entry: an ESM entry, an IIFE entry or a named chunk. */
  readonly entryPoint?: string;
}

export interface CdnBuild {
  readonly outdir: string;
  readonly files: readonly CdnFile[];
  /** gzip-9 bytes of `mermaid.esm.min.mjs` and every file it imports statically. */
  readonly esmClosureGzip: number;
  /** gzip-9 bytes of `mermaid.min.js` (informational only; no budget, D911). */
  readonly iifeGzip: number;
}

const toPosix = (p: string): string => p.split(sep).join('/');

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

/** The stable chunk name of a lazily imported source module: `<prefix>/<package>-<path in src>`. */
function chunkName(file: string, prefix: string, cache?: Map<string, string>): string {
  const pkg = packageOf(file, cache);
  if (!pkg) throw new Error(`cdn build: lazy import outside the workspace packages: ${file}`);
  const inSrc = toPosix(relative(join(pkg.dir, 'src'), file)).replace(/\.[cm]?[jt]s$/, '');
  const short = pkg.dir.slice(PACKAGES_DIR.length + 1);
  return `${prefix}/${inSrc === 'index' ? short : `${short}-${inSrc.replaceAll('/', '-')}`}`;
}

/** The `language` entries of the first-party diagram packages `mermaid` depends on. */
function languageEntries(): string[] {
  const manifest = JSON.parse(readFileSync(join(PACKAGE_DIR, 'package.json'), 'utf8')) as {
    dependencies: Record<string, string>;
  };
  const out: string[] = [];
  for (const dep of Object.keys(manifest.dependencies)) {
    if (!dep.startsWith('@mermaid-js/diagram-')) continue;
    const dir = realpathSync(join(PACKAGE_DIR, 'node_modules', dep));
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
      exports: Record<string, Record<string, string> | undefined>;
    };
    const source = pkg.exports['./language']?.['mermaid-source'];
    if (source) out.push(join(dir, source));
  }
  return out;
}

/** Third-party licence notices banner embedded in standalone classic IIFE bundles (`mermaid.js` / `mermaid.min.js`). */
function iifeNoticeBanner(): string {
  const notices = [
    readFileSync(join(PACKAGE_DIR, 'THIRD_PARTY_NOTICES'), 'utf8').trim(),
    readFileSync(join(PACKAGES_DIR, 'core/THIRD_PARTY_NOTICES'), 'utf8').trim(),
  ]
    .join('\n\n')
    .replaceAll('*/', '* /');
  return `/*!\n${notices}\n*/`;
}

const COMMON: BuildOptions = {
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

/** Pass 1: the source modules `src/cdn.ts` imports lazily, found by a plain split build. */
async function lazyTargets(outdir: string): Promise<{ targets: string[]; importers: Set<string> }> {
  const result = await build({
    ...COMMON,
    minify: false,
    entryPoints: [join(PACKAGE_DIR, 'src/cdn.ts')],
    outdir,
    format: 'esm',
    splitting: true,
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
 * Rewrites each lazy import in `importers` to load `<chunk>.mjs` from `cdnBase`. An
 * importer that `plan` anchors (D313) gets its anchoring imports here too.
 */
function cdnImports(
  importers: ReadonlySet<string>,
  names: ReadonlyMap<string, string>,
  plan?: StableCorePlan
): Plugin {
  return {
    name: 'mermaid-cdn-imports',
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
          if (!name) throw new Error(`cdn build: cannot name the lazy import "${spec}" in ${file}`);
          urls.set(spec!, `${name}.mjs`);
        }
        // The import goes last (imports hoist).
        const contents =
          source.replace(
            DYNAMIC_IMPORT,
            (_m, _q, spec: string) => `import(${CDN_URL}(${JSON.stringify(urls.get(spec))}))`
          ) + `\nimport { cdnUrl as ${CDN_URL} } from ${JSON.stringify(CDN_BASE_MODULE)};\n`;
        return {
          contents: plan ? plan.anchor(file, contents) : contents,
          loader: file.endsWith('.ts') ? 'ts' : 'js',
          resolveDir: dirname(file),
        };
      });
    },
  };
}

function filesOf(meta: Metafile, outdir: string, written: Map<string, Buffer>): CdnFile[] {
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

interface EsmBuildSpec {
  readonly entry: string;
  readonly outFile: string;
  readonly outdir: string;
  readonly importers: ReadonlySet<string>;
  readonly names: ReadonlyMap<string, string>;
  readonly chunkNames: string;
  readonly minify: boolean;
  readonly plan?: StableCorePlan;
}

function esmOptions(spec: EsmBuildSpec): BuildOptions {
  return {
    ...COMMON,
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
      cdnImports(spec.importers, spec.names, spec.plan),
      ...(spec.plan ? [stableCorePlugin(spec.plan)] : []),
    ],
  };
}

function iifeOptions(
  entry: string,
  outfile: string,
  banner: string,
  minify: boolean
): BuildOptions {
  return {
    ...COMMON,
    minify,
    legalComments: 'inline',
    banner: { js: banner },
    entryPoints: [entry],
    outfile,
    format: 'iife',
    splitting: false,
  };
}

/** Builds all five standard CDN files into `outdir` (default `dist`), replacing an earlier CDN build. */
export async function buildCdn(outdir: string = join(PACKAGE_DIR, 'dist')): Promise<CdnBuild> {
  const pkgCache = new Map<string, string>();
  const { targets, importers } = await lazyTargets(outdir);
  const languages = languageEntries();
  const minNames = new Map([
    ...targets.map((t) => [t, chunkName(t, 'chunks', pkgCache)] as const),
    ...languages.map((l) => [l, chunkName(l, 'chunks', pkgCache)] as const),
  ]);
  const plainNames = new Map(
    targets.map((t) => [t, chunkName(t, 'chunks/esm', pkgCache)] as const)
  );
  const esmEntry = join(PACKAGE_DIR, 'src/cdn.ts');
  const iifeEntry = join(PACKAGE_DIR, 'src/cdn-iife.ts');
  const banner = iifeNoticeBanner();

  // D313: the same build once more, with every lazy import target anchored to core's shared modules.
  const plan = stableCorePlan(
    (
      await build(
        esmOptions({
          entry: esmEntry,
          outFile: ESM_FILE,
          outdir,
          importers,
          names: minNames,
          chunkNames: 'chunks/[name]-[hash]',
          minify: false,
        })
      )
    ).metafile!,
    PACKAGES_DIR,
    esmEntry,
    [targets, languages]
  );

  const [esmMin, esmPlain, iifeMin, iifePlain] = await Promise.all([
    build(
      esmOptions({
        entry: esmEntry,
        outFile: ESM_FILE,
        outdir,
        importers,
        names: minNames,
        chunkNames: 'chunks/[name]-[hash]',
        minify: true,
        plan,
      })
    ),
    build(
      esmOptions({
        entry: esmEntry,
        outFile: ESM_PLAIN_FILE,
        outdir,
        importers,
        names: plainNames,
        chunkNames: 'chunks/esm/[name]-[hash]',
        minify: false,
        plan,
      })
    ),
    build(iifeOptions(iifeEntry, join(outdir, IIFE_FILE), banner, true)),
    build(iifeOptions(iifeEntry, join(outdir, IIFE_PLAIN_FILE), banner, false)),
  ]);

  rmSync(join(outdir, 'chunks'), { recursive: true, force: true });
  const written = new Map<string, Buffer>();
  for (const res of [esmMin, esmPlain, iifeMin, iifePlain]) {
    for (const f of res.outputFiles!) {
      const bytes = Buffer.from(f.contents);
      mkdirSync(dirname(f.path), { recursive: true });
      writeFileSync(f.path, bytes);
      written.set(toPosix(relative(outdir, f.path)), bytes);
    }
  }
  const coreBytes = Buffer.from(CORE_REEXPORT, 'utf8');
  mkdirSync(outdir, { recursive: true });
  writeFileSync(join(outdir, CORE_FILE), coreBytes);
  written.set(CORE_FILE, coreBytes);

  const files: CdnFile[] = [
    ...filesOf(esmMin.metafile!, outdir, written),
    ...filesOf(esmPlain.metafile!, outdir, written),
    ...filesOf(iifeMin.metafile!, outdir, written),
    ...filesOf(iifePlain.metafile!, outdir, written),
    {
      path: CORE_FILE,
      gzip: gzipSync(coreBytes, { level: 9 }).length,
      imports: [],
      lazy: [],
    },
  ];
  // A relative lazy import would load from the ESM file's directory, not from `cdnBase`.
  const relative_ = files.filter((f) => f.lazy.length > 0).map((f) => f.path);
  if (relative_.length > 0)
    throw new Error(`cdn build: relative lazy imports left in ${relative_.join(', ')}`);
  return {
    outdir,
    files,
    esmClosureGzip: closureGzip(files, ESM_FILE),
    iifeGzip: files.find((f) => f.path === IIFE_FILE)!.gzip,
  };
}

const kb = (bytes: number): string => `${(bytes / 1024).toFixed(1)} KB`;

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = await buildCdn(process.argv[2] ? resolve(process.argv[2]) : undefined);
  console.log(
    `CDN build: ${ESM_FILE} with its static imports ${kb(out.esmClosureGzip)} gz, ` +
      `${IIFE_FILE} ${kb(out.iifeGzip)} gz, ${out.files.length} files`
  );
}
