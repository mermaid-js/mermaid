import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

export interface MeasuredPackageSize {
  readonly entryBytes: number;
  readonly lazyBytes: number;
  readonly sizeHint: string;
  readonly lazyHint?: string;
}

export type BundleSizesData = Record<string, MeasuredPackageSize>;

const MEASURED_PACKAGES: ReadonlyArray<{ id: string; dir: string }> = [
  { id: 'icons', dir: 'plugin-icons' },
  { id: 'math', dir: 'plugin-math' },
  { id: 'hand-drawn', dir: 'plugin-hand-drawn' },
  { id: 'interactions', dir: 'plugin-interactions' },
  { id: 'html-labels', dir: 'plugin-html-labels' },
  { id: 'layout-elk', dir: 'layout-elk' },
  { id: 'layout-grid', dir: 'layout-grid' },
  { id: 'layout-tidy-tree', dir: 'layout-tidy-tree' },
];

function findPackagesRoot(): string {
  const candidates = [
    resolve(process.cwd(), 'packages'),
    resolve(process.cwd(), '..'),
  ];
  const found = candidates.find((dir) => existsSync(resolve(dir, 'plugin-icons/src/index.ts')));
  if (!found) {
    throw new Error(`Could not locate workspace packages directory from ${process.cwd()}`);
  }
  return found;
}

export function formatKb(bytes: number): string {
  const kb = bytes / 1024;
  return kb >= 100 ? `${Math.round(kb)} kB` : `${kb.toFixed(1)} kB`;
}

async function measurePackage(packagesRoot: string, dir: string): Promise<MeasuredPackageSize> {
  const entry = resolve(packagesRoot, dir, 'src/index.ts');
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    write: false,
    outdir: 'out',
    external: ['@mermaid-js/*'],
    logLevel: 'silent',
  });

  let entryBytes = 0;
  let lazyBytes = 0;

  for (const file of result.outputFiles) {
    if (!file.path.endsWith('.js')) continue;
    const gz = gzipSync(file.contents, { level: 9 }).byteLength;
    if (file.path.endsWith('/index.js') || file.path.endsWith('\\index.js')) {
      entryBytes += gz;
    } else {
      lazyBytes += gz;
    }
  }

  const hasLazy = lazyBytes > 0;
  return {
    entryBytes,
    lazyBytes,
    sizeHint: hasLazy ? `+${formatKb(entryBytes)} gz (lazy)` : `+${formatKb(entryBytes)} gz`,
    ...(hasLazy ? { lazyHint: `lazy ${formatKb(lazyBytes)} chunk` } : {}),
  };
}

/**
 * Measures real minified + gzipped entry (and lazy dynamic-import chunk) sizes
 * for every optional plugin and layout package at VitePress build time.
 */
export async function loadBundleSizes(): Promise<BundleSizesData> {
  const packagesRoot = findPackagesRoot();
  const entries = await Promise.all(
    MEASURED_PACKAGES.map(async ({ id, dir }) => [id, await measurePackage(packagesRoot, dir)] as const)
  );
  return Object.fromEntries(entries);
}
