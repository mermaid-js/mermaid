// cspell:words mathjax roughjs hachure dompurify elkjs iconify fmin Preet Vjacheslav Trushkin Bostock Frederickson Gratzl Ploeg Shihn Cure
/**
 * Max's CDN build (mermaid-js/mermaid-v13#1716; D908, D909, D911, D913), run by
 * `@mermaid-js/mermaid-max`'s `build` script after `tsc`:
 *
 * - `dist/mermaid-max.esm.min.mjs`: `src/cdn.ts` as minified lazy ESM. Every module
 *   `mermaid-max` imports lazily (every diagram package, its `ascii` entry, the themes, and
 *   every first-party plugin and layout engine body) is its own file under `dist/chunks/` with
 *   a stable name (`diagram-flowchart.mjs`, `plugin-math-engine.mjs`, `layout-elk-adapter.mjs`,
 *   `plugin-hand-drawn.mjs`, …); code they share is split into hashed `chunks/chunk-*.mjs`.
 * - `dist/mermaid-max.esm.mjs`: non-minified lazy ESM with its own non-minified chunks under
 *   `dist/chunks/esm/`.
 * - `dist/THIRD_PARTY_NOTICES`: full third-party licence texts copied alongside the CDN files
 *   so copying `dist/` to another host stays self-contained and preserves attribution.
 *
 * Lazy ESM build only (no single-file classic IIFE for max, D908/D910). No source maps are
 * emitted (D913, mermaid-js/mermaid-v13#1718).
 *
 * Node only: a build tool outside `src`, never part of the published modules.
 */
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build, type BuildOptions, type Metafile, type Plugin } from 'esbuild';
import {
  stableCorePlan,
  stableCorePlugin,
  type StableCorePlan,
} from '../../bench/src/stable-chunks.ts';
import { texDefaultFont } from '../../plugin-math/scripts/bundle.ts';

const PACKAGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGES_DIR = resolve(PACKAGE_DIR, '..');
const REPO_DIR = resolve(PACKAGES_DIR, '..');

export const ESM_FILE = 'mermaid-max.esm.min.mjs';
export const ESM_PLAIN_FILE = 'mermaid-max.esm.mjs';

/** The module the rewritten lazy imports take their URLs from; `src/cdn.ts` sets its base. */
const CDN_BASE_MODULE = join(PACKAGES_DIR, 'mermaid-base/src/cdn-base.ts');
const CDN_URL = '__mermaidCdnUrl';

/** A lazy import's dynamic `import('…')` in source text (single or double quotes). */
const DYNAMIC_IMPORT = /\bimport\((['"])([^'"]+)\1\)/g;

const ENTRY_BANNER =
  '/*! @mermaid-js/mermaid-max | MIT License | Bundles @braintree/sanitize-url (MIT) and ' +
  'mermaid-ascii (MIT); lazy chunks bundle MathJax (Apache-2.0), elkjs (EPL-2.0 OR ' +
  'GPL-3.0-or-later), DOMPurify (Apache-2.0), roughjs (MIT), @iconify/utils (MIT), ' +
  'non-layered-tidy-tree-layout (MIT), d3-sankey/d3-array/d3-shape (BSD-3-Clause), ' +
  'd3-hierarchy/d3-format (ISC), venn.js (MIT) and fmin (BSD-3-Clause). ' +
  'See THIRD_PARTY_NOTICES. */';

/** Per-chunk legal notice banners (keyed by chunk basename without `.mjs`). */
const CHUNK_BANNERS: Readonly<Record<string, string>> = {
  'plugin-math-engine':
    '/*! @mermaid-js/plugin-math engine: bundles MathJax (@mathjax/src 4.1.3) and ' +
    '@mathjax/mathjax-tex-font 4.1.3, Copyright (c) 2017-2026 The MathJax Consortium, ' +
    'Apache-2.0: see THIRD_PARTY_NOTICES. */',
  'layout-elk-adapter':
    '/*! @mermaid-js/layout-elk: bundles elkjs 0.12.0, Copyright (c) 2017 Kiel University ' +
    'and others, EPL-2.0 OR GPL-3.0-or-later (https://github.com/kieler/elkjs): ' +
    'see THIRD_PARTY_NOTICES. */',
  'plugin-html-labels':
    '/*! @mermaid-js/plugin-html-labels: bundles DOMPurify 3.5.0, (c) Cure53 and other ' +
    'contributors, used under Apache-2.0 (https://github.com/cure53/DOMPurify): ' +
    'see THIRD_PARTY_NOTICES. */',
  'plugin-hand-drawn':
    '/*! @mermaid-js/plugin-hand-drawn: bundles roughjs 4.6.6 (and hachure-fill, ' +
    'path-data-parser, points-on-curve, points-on-path), Copyright (c) 2019-2023 Preet Shihn, ' +
    'MIT: see THIRD_PARTY_NOTICES. */',
  'plugin-icons':
    '/*! @mermaid-js/plugin-icons: includes code ported from @iconify/utils 3.1.7, ' +
    'Copyright (c) 2021-PRESENT Vjacheslav Trushkin, MIT: see THIRD_PARTY_NOTICES. */',
  'layout-tidy-tree-engine':
    '/*! @mermaid-js/layout-tidy-tree: adapted from non-layered-tidy-tree-layout v2.0.2 ' +
    '(van der Ploeg 2014), Copyright (c) 2019 Michael Wong, MIT: see THIRD_PARTY_NOTICES. */',
  'diagram-sankey':
    '/*! @mermaid-js/diagram-sankey: includes code ported from d3-sankey, d3-array and ' +
    'd3-shape, Copyright Mike Bostock, BSD-3-Clause: see THIRD_PARTY_NOTICES. */',
  'diagram-treemap':
    '/*! @mermaid-js/diagram-treemap: includes code ported from d3-hierarchy and d3-format, ' +
    'Copyright Mike Bostock, ISC: see THIRD_PARTY_NOTICES. */',
  'diagram-venn':
    '/*! @mermaid-js/diagram-venn: includes code ported from venn.js (MIT, Copyright (c) ' +
    '2013 Ben Frederickson, Copyright (c) 2021 Samuel Gratzl) and fmin (BSD-3-Clause, ' +
    'Copyright 2016 Ben Frederickson): see THIRD_PARTY_NOTICES. */',
};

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

export interface CdnBuild {
  readonly outdir: string;
  readonly files: readonly CdnFile[];
  /** gzip-9 bytes of `mermaid-max.esm.min.mjs` and every file it imports statically. */
  readonly esmClosureGzip: number;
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

/**
 * The stable chunk name of a lazily imported module:
 * - workspace modules: `<prefix>/<package>-<path in src>` (or `<prefix>/<package>` for `src/index`)
 * - third-party modules in `node_modules`: `<prefix>/vendor-<sanitized package/path>`
 */
function chunkName(file: string, prefix: string, cache?: Map<string, string>): string {
  const pkg = packageOf(file, cache);
  if (pkg) {
    const inSrc = toPosix(relative(join(pkg.dir, 'src'), file)).replace(/\.[cm]?[jt]s$/, '');
    const short = pkg.dir.slice(PACKAGES_DIR.length + 1);
    return `${prefix}/${inSrc === 'index' ? short : `${short}-${inSrc.replaceAll('/', '-')}`}`;
  }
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
  throw new Error(`max cdn build: lazy import outside workspace and node_modules: ${file}`);
}

/** Legal notice banner for `relPath` (relative to `outdir`), or undefined when none applies. */
function bannerFor(relPath: string): string | undefined {
  if (relPath === ESM_FILE || relPath === ESM_PLAIN_FILE) return ENTRY_BANNER;
  const match = /^chunks\/(?:esm\/)?([^/]+)\.mjs$/.exec(relPath);
  return match ? CHUNK_BANNERS[match[1]!] : undefined;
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
  conditions: ['mermaid-source'],
  define: { __MERMAID_BENCH__: 'false', __MERMAID_BROWSER__: 'true' },
  // Strip raw upstream legal comments (e.g. DOMPurify's dual-licence comment that names MPL-2.0)
  // and emit explicit per-chunk Apache-2.0 / MIT / EPL-2.0 / BSD-3-Clause / ISC banners +
  // THIRD_PARTY_NOTICES instead (D818).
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
    plugins: [texDefaultFont],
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
function cdnImports(
  importers: ReadonlySet<string>,
  names: ReadonlyMap<string, string>,
  plan?: StableCorePlan
): Plugin {
  return {
    name: 'mermaid-max-cdn-imports',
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
          if (!name)
            throw new Error(`max cdn build: cannot name the lazy import "${spec}" in ${file}`);
          urls.set(spec!, `${name}.mjs`);
        }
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
      texDefaultFont,
      cdnImports(spec.importers, spec.names, spec.plan),
      ...(spec.plan ? [stableCorePlugin(spec.plan)] : []),
    ],
  };
}

/** Builds max's lazy ESM CDN files into `outdir` (default `dist`), replacing an earlier CDN build. */
export async function buildCdn(outdir: string = join(PACKAGE_DIR, 'dist')): Promise<CdnBuild> {
  const pkgCache = new Map<string, string>();
  const { targets, importers } = await lazyTargets(outdir);
  const minNames = new Map(targets.map((t) => [t, chunkName(t, 'chunks', pkgCache)] as const));
  const plainNames = new Map(
    targets.map((t) => [t, chunkName(t, 'chunks/esm', pkgCache)] as const)
  );
  const esmEntry = join(PACKAGE_DIR, 'src/cdn.ts');

  // D313: anchor every lazy import target to core's shared modules.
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
    [targets]
  );

  const [esmMin, esmPlain] = await Promise.all([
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
  ]);

  rmSync(join(outdir, 'chunks'), { recursive: true, force: true });
  const written = new Map<string, Buffer>();
  for (const res of [esmMin, esmPlain]) {
    for (const f of res.outputFiles!) {
      const relPath = toPosix(relative(outdir, f.path));
      const banner = bannerFor(relPath);
      const raw = Buffer.from(f.contents);
      const bytes = banner ? Buffer.concat([Buffer.from(`${banner}\n`, 'utf8'), raw]) : raw;
      mkdirSync(dirname(f.path), { recursive: true });
      writeFileSync(f.path, bytes);
      written.set(relPath, bytes);
    }
  }
  mkdirSync(outdir, { recursive: true });
  copyFileSync(join(PACKAGE_DIR, 'THIRD_PARTY_NOTICES'), join(outdir, 'THIRD_PARTY_NOTICES'));

  const files: CdnFile[] = [
    ...filesOf(esmMin.metafile!, outdir, written),
    ...filesOf(esmPlain.metafile!, outdir, written),
  ];
  const relative_ = files.filter((f) => f.lazy.length > 0).map((f) => f.path);
  if (relative_.length > 0)
    throw new Error(`max cdn build: relative lazy imports left in ${relative_.join(', ')}`);
  return {
    outdir,
    files,
    esmClosureGzip: closureGzip(files, ESM_FILE),
  };
}

const kb = (bytes: number): string => `${(bytes / 1024).toFixed(1)} KB`;

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = await buildCdn(process.argv[2] ? resolve(process.argv[2]) : undefined);
  console.log(
    `Max CDN build: ${ESM_FILE} with its static imports ${kb(out.esmClosureGzip)} gz, ${out.files.length} files`
  );
}
