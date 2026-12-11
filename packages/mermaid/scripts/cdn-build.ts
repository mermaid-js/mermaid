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
 * No source maps are emitted (D914, mermaid-js/mermaid-v13#1718).
 * Node only: a build tool outside `src`, never part of the published modules.
 */
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build, type BuildOptions } from 'esbuild';
import {
  assertNoRelativeLazy,
  buildLazyEsmPair,
  CDN_COMMON_OPTIONS,
  chunkName,
  closureGzip,
  filesOf,
  formatKb,
  lazyTargets,
  PACKAGES_DIR,
  runCdnBuildCli,
  writeCdnOutputs,
  type CdnFile,
} from '../../../tools/workspace/cdn-esbuild.ts';

export { closureGzip, type CdnFile };

const PACKAGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const ESM_FILE = 'mermaid.esm.min.mjs';
export const ESM_PLAIN_FILE = 'mermaid.esm.mjs';
export const IIFE_FILE = 'mermaid.min.js';
export const IIFE_PLAIN_FILE = 'mermaid.js';
export const CORE_FILE = 'mermaid.core.mjs';

/** The module the rewritten lazy imports take their URLs from; `cdn.ts` sets its base. */
const CDN_BASE_MODULE = join(PACKAGE_DIR, 'src/cdn-base.ts');
const CORE_REEXPORT = "export * from './index.js';\nexport { default } from './index.js';\n";

export interface CdnBuild {
  readonly outdir: string;
  readonly files: readonly CdnFile[];
  /** gzip-9 bytes of `mermaid.esm.min.mjs` and every file it imports statically. */
  readonly esmClosureGzip: number;
  /** gzip-9 bytes of `mermaid.min.js` (informational only; no budget, D911). */
  readonly iifeGzip: number;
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

function iifeOptions(
  entry: string,
  outfile: string,
  banner: string,
  minify: boolean
): BuildOptions {
  return {
    ...CDN_COMMON_OPTIONS,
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
  const cache = new Map<string, string>();
  const esmEntry = join(PACKAGE_DIR, 'src/cdn.ts');
  const iifeEntry = join(PACKAGE_DIR, 'src/cdn-iife.ts');
  const { targets, importers } = await lazyTargets({ entry: esmEntry, outdir });
  const languages = languageEntries();
  const minNames = new Map([
    ...targets.map((t) => [t, chunkName(t, 'chunks', { cache })] as const),
    ...languages.map((l) => [l, chunkName(l, 'chunks', { cache })] as const),
  ]);
  const plainNames = new Map(
    targets.map((t) => [t, chunkName(t, 'chunks/esm', { cache })] as const)
  );
  const banner = iifeNoticeBanner();

  const [[esmMin, esmPlain], iifeMin, iifePlain] = await Promise.all([
    buildLazyEsmPair({
      entry: esmEntry,
      minOutFile: ESM_FILE,
      plainOutFile: ESM_PLAIN_FILE,
      outdir,
      importers,
      minNames,
      plainNames,
      anchorGroups: [targets, languages],
      cdnBaseModule: CDN_BASE_MODULE,
      pluginName: 'mermaid-cdn-imports',
      label: 'cdn build',
    }),
    build(iifeOptions(iifeEntry, join(outdir, IIFE_FILE), banner, true)),
    build(iifeOptions(iifeEntry, join(outdir, IIFE_PLAIN_FILE), banner, false)),
  ]);

  const written = writeCdnOutputs([esmMin, esmPlain, iifeMin, iifePlain], outdir);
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
  assertNoRelativeLazy(files, 'cdn build');
  return {
    outdir,
    files,
    esmClosureGzip: closureGzip(files, ESM_FILE),
    iifeGzip: files.find((f) => f.path === IIFE_FILE)!.gzip,
  };
}

await runCdnBuildCli(
  import.meta.url,
  buildCdn,
  (out) =>
    `CDN build: ${ESM_FILE} with its static imports ${formatKb(out.esmClosureGzip)} gz, ` +
    `${IIFE_FILE} ${formatKb(out.iifeGzip)} gz, ${out.files.length} files`
);
