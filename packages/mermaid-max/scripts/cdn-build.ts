// cspell:words mathjax roughjs hachure dompurify elkjs iconify fmin Preet Vjacheslav Trushkin Bostock Frederickson Gratzl Ploeg Shihn Cure
/**
 * Max's CDN build (mermaid-js/mermaid-v13#1716; D909, D910, D912, D914), run by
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
 * Lazy ESM build only (no single-file classic IIFE for max, D909/D911). No source maps are
 * emitted (D914, mermaid-js/mermaid-v13#1718).
 *
 * Node only: a build tool outside `src`, never part of the published modules.
 */
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertNoRelativeLazy,
  buildLazyEsmPair,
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
import { texDefaultFont } from '../../plugin-math/scripts/bundle.ts';

export { closureGzip, type CdnFile };

const PACKAGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const ESM_FILE = 'mermaid-max.esm.min.mjs';
export const ESM_PLAIN_FILE = 'mermaid-max.esm.mjs';

/** The module the rewritten lazy imports take their URLs from; `src/cdn.ts` sets its base. */
const CDN_BASE_MODULE = join(PACKAGES_DIR, 'mermaid-base/src/cdn-base.ts');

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

export interface CdnBuild {
  readonly outdir: string;
  readonly files: readonly CdnFile[];
  /** gzip-9 bytes of `mermaid-max.esm.min.mjs` and every file it imports statically. */
  readonly esmClosureGzip: number;
}

/** Legal notice banner for `relPath` (relative to `outdir`), or undefined when none applies. */
function bannerFor(relPath: string): string | undefined {
  if (relPath === ESM_FILE || relPath === ESM_PLAIN_FILE) return ENTRY_BANNER;
  const match = /^chunks\/(?:esm\/)?([^/]+)\.mjs$/.exec(relPath);
  return match ? CHUNK_BANNERS[match[1]!] : undefined;
}

/** Builds max's lazy ESM CDN files into `outdir` (default `dist`), replacing an earlier CDN build. */
export async function buildCdn(outdir: string = join(PACKAGE_DIR, 'dist')): Promise<CdnBuild> {
  const cache = new Map<string, string>();
  const esmEntry = join(PACKAGE_DIR, 'src/cdn.ts');
  const { targets, importers } = await lazyTargets({
    entry: esmEntry,
    outdir,
    plugins: [texDefaultFont],
  });
  const chunkOpts = { allowVendor: true, label: 'max cdn build', cache } as const;
  const minNames = new Map(targets.map((t) => [t, chunkName(t, 'chunks', chunkOpts)] as const));
  const plainNames = new Map(
    targets.map((t) => [t, chunkName(t, 'chunks/esm', chunkOpts)] as const)
  );

  const [esmMin, esmPlain] = await buildLazyEsmPair({
    entry: esmEntry,
    minOutFile: ESM_FILE,
    plainOutFile: ESM_PLAIN_FILE,
    outdir,
    importers,
    minNames,
    plainNames,
    anchorGroups: [targets],
    cdnBaseModule: CDN_BASE_MODULE,
    pluginName: 'mermaid-max-cdn-imports',
    label: 'max cdn build',
    extraPlugins: [texDefaultFont],
  });

  const written = writeCdnOutputs([esmMin, esmPlain], outdir, bannerFor);
  mkdirSync(outdir, { recursive: true });
  copyFileSync(join(PACKAGE_DIR, 'THIRD_PARTY_NOTICES'), join(outdir, 'THIRD_PARTY_NOTICES'));

  const files: CdnFile[] = [
    ...filesOf(esmMin.metafile!, outdir, written),
    ...filesOf(esmPlain.metafile!, outdir, written),
  ];
  assertNoRelativeLazy(files, 'max cdn build');
  return {
    outdir,
    files,
    esmClosureGzip: closureGzip(files, ESM_FILE),
  };
}

await runCdnBuildCli(
  import.meta.url,
  buildCdn,
  (out) =>
    `Max CDN build: ${ESM_FILE} with its static imports ${formatKb(out.esmClosureGzip)} gz, ${out.files.length} files`
);
