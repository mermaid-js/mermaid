/**
 * Size measurements for the distribution tiers (`@mermaid-js/mermaid-base`, `mermaid`,
 * `@mermaid-js/mermaid-max`) and standalone optional layout packages (`@mermaid-js/layout-grid`)
 * (mermaid-js/mermaid-v13#1720; D909, D910, D913).
 *
 * Max's CDN folder is deliberately not measured (out of scope in spec #1704): only the entry's
 * static import closure — what a page loads before any diagram — is measured and budgeted.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'esbuild';
import { bundle, summarise } from './build.ts';
import type { ClosureSize } from './size-budget.ts';
import { measureMaxSize, measureStaticClosure } from './size-budget.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/** Source entry of `@mermaid-js/mermaid-base`. */
export const MERMAID_BASE_ENTRY = 'packages/mermaid-base/src/index.ts';
/** Source entry of `@mermaid-js/layout-grid`. */
export const LAYOUT_GRID_ENTRY = 'packages/layout-grid/src/index.ts';

/**
 * Source modules of the eight browser-compatible plugin and layout engine bodies registered lazily
 * by `@mermaid-js/mermaid-max` (D909, D910). None may appear in max's static import closure.
 */
export const MAX_PLUGIN_AND_LAYOUT_ENGINES = [
  'packages/plugin-hand-drawn/src/index.ts',
  'packages/plugin-html-labels/src/index.ts',
  'packages/plugin-icons/src/index.ts',
  'packages/plugin-interactions/src/index.ts',
  'packages/plugin-math/src/engine.ts',
  'packages/layout-elk/src/adapter.ts',
  'packages/layout-tidy-tree/src/engine.ts',
  'packages/layout-grid/src/engine.ts',
] as const;

/** Leaves `@mermaid-js/core` out of standalone layout package measurements (peer dependency). */
const externalCore: Plugin = {
  name: 'external-core',
  setup(build) {
    build.onResolve({ filter: /^@mermaid-js\/core(\/|$)/ }, (args) => ({
      path: args.path,
      external: true,
    }));
  },
};

export interface StandalonePackageSize {
  /** What loads when the package is imported (loader + config fragment). Raw and gzip bytes. */
  entry: { raw: number; gzip: number };
  /** What loads lazily when a diagram uses the package's engine. Raw and gzip bytes. */
  engine: { raw: number; gzip: number };
  /** Source modules outside the package's own `src/` directory. Empty when it stands alone. */
  foreign: string[];
}

/** Bundles a standalone layout package with `@mermaid-js/core` external and sizes entry vs engine. */
export async function measureStandaloneLayout(
  entry: string,
  pkgDir: string,
  outdir: string = mkdtempSync(join(tmpdir(), `bench-${pkgDir}-`))
): Promise<StandalonePackageSize> {
  const built = await bundle({
    entry: join(ROOT, entry),
    outdir,
    bench: false,
    plugins: [externalCore],
    stableCore: false,
  });
  const entrySize = summarise(
    built.files.filter((f) => f.path === built.entryFile),
    'static'
  );
  const engineSize = summarise(
    built.files.filter((f) => f.path !== built.entryFile),
    'static'
  );
  const inputs = Object.values(built.graph).flatMap((node) => node.inputs);
  const prefix = `packages/${pkgDir}/src/`;
  return {
    entry: { raw: entrySize.raw, gzip: entrySize.gzip },
    engine: { raw: engineSize.raw, gzip: engineSize.gzip },
    foreign: [...new Set(inputs.filter((input) => !input.startsWith(prefix)))],
  };
}

/** Measures `@mermaid-js/layout-grid` standalone (core external): entry vs lazy engine. */
export function measureLayoutGridSize(outdir?: string): Promise<StandalonePackageSize> {
  return measureStandaloneLayout(LAYOUT_GRID_ENTRY, 'layout-grid', outdir);
}

/** Measures `@mermaid-js/mermaid-base`'s static import closure (`src/index.ts`). */
export function measureMermaidBaseSize(outdir?: string): Promise<ClosureSize> {
  return measureStaticClosure(MERMAID_BASE_ENTRY, outdir);
}

/** Every source module bundled into the files of `closure.size` (the static import closure). */
export function staticClosureInputs(closure: ClosureSize): string[] {
  return [
    ...new Set(closure.size.files.flatMap((file) => closure.bundle.graph[file.path]?.inputs ?? [])),
  ].sort();
}

export interface LayoutPackageSize {
  /** Package folder name under `packages/` (e.g. `layout-grid`). */
  pkg: string;
  /** Loader entry + config fragment, gzip-9 bytes (core external). */
  entry: number;
  /** Lazy layout engine chunk, gzip-9 bytes (core external). */
  engine: number;
}

export interface TierSizes {
  /** `@mermaid-js/mermaid-base` static import closure (`src/index.ts`), gzip-9 bytes. */
  mermaidBase: number;
  /** `mermaid` core static import closure (`src/cdn.ts`), gzip-9 bytes. */
  mermaidCore: number;
  /** `@mermaid-js/mermaid-max` entry static import closure (`src/cdn.ts`), gzip-9 bytes. */
  mermaidMaxEntry: number;
  /** Standalone optional layout packages (core external). */
  layouts: LayoutPackageSize[];
}

/**
 * Measures the distribution tiers and optional layout packages for `size-report` (#1720).
 * Max's full CDN folder is deliberately not measured: only its entry static closure is included.
 */
export async function measureTierSizes(mermaidCore: number): Promise<TierSizes> {
  const gridDir = mkdtempSync(join(tmpdir(), 'bench-grid-'));
  try {
    const [base, max, grid] = await Promise.all([
      measureMermaidBaseSize(),
      measureMaxSize(),
      measureLayoutGridSize(gridDir),
    ]);
    return {
      mermaidBase: base.size.gzip,
      mermaidCore,
      mermaidMaxEntry: max.gzip,
      layouts: [{ pkg: 'layout-grid', entry: grid.entry.gzip, engine: grid.engine.gzip }],
    };
  } finally {
    rmSync(gridDir, { recursive: true, force: true });
  }
}
