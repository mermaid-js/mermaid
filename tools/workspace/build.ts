/**
 * Incremental topological build across all buildable workspace packages (`packages/**`).
 *
 * Replaces `pnpm -r --filter "./packages/**" run build`:
 * - Discovers all buildable packages from `pnpm-workspace.yaml` via `node:fs` (no `pnpm ls`).
 * - Schedules packages in strict topological order with critical-path priority at full CPU
 *   parallelism (unblocking `core` → `shared`/`language-service` → downstream packages ASAP).
 * - Runs `tsc -p <tsconfig>` steps inside a lazily-started persistent TypeScript worker pool
 *   (`TsWorkerPool`) so cold builds avoid ~50× Node + `typescript.js` startup overhead.
 * - Caches per-package content hashes and `dist/` inventories under `node_modules/.cache/build/`
 *   (never inside `dist/`) so warm builds finish in under a second while remaining 100% sound.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { ROOT } from './diagrams.ts';
import { runProcess } from './parallel.ts';
import {
  discoverWorkspacePackages,
  loadTimings,
  safeReaddir,
  saveTimings,
  TsWorkerPool,
  type PackageManifest,
  type WorkspacePackageInfo,
} from './typecheck.ts';

const CACHE_VERSION = 1;
const TSC_PROJECT = /^tsc\s+-p\s+(\S+)$/;
const CDN_BUILD_STEP = /^(?:tsx|node)\s+scripts\/cdn-build\.ts$/;
const SPEC_FILE = /\.spec\.[cm]?[jt]sx?$|\.snap$/;
const SKIP_SOURCE_DIRS = new Set(['node_modules', 'dist', '.git', 'coverage']);

export interface BuildablePackage {
  readonly dir: string;
  readonly name: string;
  readonly buildScript: string;
  /** Workspace-relative dirs of buildable packages this package depends on. */
  readonly deps: readonly string[];
  /** Workspace-relative dirs of buildable packages that depend on this package. */
  readonly dependents: readonly string[];
  /** True when the package bundles workspace sources directly (e.g. esbuild/vite/cdn-build). */
  readonly bundlesSources: boolean;
}

export interface BuildPackageResult {
  readonly pkg: BuildablePackage;
  readonly ok: boolean;
  readonly cached: boolean;
  readonly skipped: boolean;
  readonly output: string;
  readonly ms: number;
}

export interface BuildOptions {
  readonly root?: string;
  readonly cacheDir?: string;
  readonly lanes?: number;
  readonly force?: boolean;
  readonly color?: boolean;
}

export interface BuildSummary {
  readonly ok: boolean;
  readonly total: number;
  readonly built: number;
  readonly cached: number;
  readonly failed: number;
  readonly skipped: number;
  readonly lanes: number;
  readonly seconds: number;
  readonly results: readonly BuildPackageResult[];
}

interface DistEntry {
  readonly path: string;
  readonly size: number;
  readonly mtimeMs: number;
}

interface CacheRecord {
  readonly version: number;
  readonly inputHash: string;
  readonly outputHash: string;
  readonly outputs: readonly DistEntry[];
}

interface PackageHashes {
  readonly inputHash: string;
  readonly outputHash: string;
}

// --- Discovery & dependency DAG ---

function allDepNames(manifest: PackageManifest): string[] {
  const names = new Set<string>();
  for (const group of [
    manifest.dependencies,
    manifest.devDependencies,
    manifest.peerDependencies,
    manifest.optionalDependencies,
  ]) {
    if (!group) continue;
    for (const dep of Object.keys(group)) names.add(dep);
  }
  return [...names];
}

function isBundlerScript(script: string): boolean {
  return /\b(?:vite|esbuild|cdn-build)\b/.test(script);
}

function assertAcyclic(packages: readonly BuildablePackage[]): void {
  const state = new Map<string, 'visiting' | 'done'>();
  const byDir = new Map(packages.map((p) => [p.dir, p]));
  const visit = (dir: string, stack: string[]): void => {
    const cur = state.get(dir);
    if (cur === 'done') return;
    if (cur === 'visiting') {
      throw new Error(`Circular workspace build dependency: ${[...stack, dir].join(' -> ')}`);
    }
    state.set(dir, 'visiting');
    for (const dep of byDir.get(dir)?.deps ?? []) visit(dep, [...stack, dir]);
    state.set(dir, 'done');
  };
  for (const pkg of packages) visit(pkg.dir, []);
}

/**
 * Discovers all buildable packages under `packages/**`, builds their exact workspace dependency
 * DAG, and checks for cycles.
 */
export function discoverBuildablePackages(root: string = ROOT): BuildablePackage[] {
  const workspace = discoverWorkspacePackages(root).filter(
    (
      pkg
    ): pkg is WorkspacePackageInfo & {
      readonly manifest: PackageManifest & { readonly scripts: Readonly<Record<string, string>> };
    } => pkg.dir.startsWith('packages/') && typeof pkg.manifest.scripts?.build === 'string'
  );
  const byName = new Map(workspace.map((pkg) => [pkg.name, pkg.dir]));
  const depsByDir = new Map<string, string[]>();
  const dependentsByDir = new Map<string, string[]>();
  for (const pkg of workspace) dependentsByDir.set(pkg.dir, []);

  for (const pkg of workspace) {
    const deps: string[] = [];
    for (const depName of allDepNames(pkg.manifest)) {
      const depDir = byName.get(depName);
      if (depDir && depDir !== pkg.dir) {
        deps.push(depDir);
        dependentsByDir.get(depDir)!.push(pkg.dir);
      }
    }
    deps.sort();
    depsByDir.set(pkg.dir, deps);
  }

  const packages: BuildablePackage[] = workspace.map((pkg) => {
    const buildScript = pkg.manifest.scripts.build!;
    return {
      dir: pkg.dir,
      name: pkg.name,
      buildScript,
      deps: depsByDir.get(pkg.dir)!,
      dependents: dependentsByDir.get(pkg.dir)!.sort(),
      bundlesSources: isBundlerScript(buildScript),
    };
  });
  assertAcyclic(packages);
  return packages;
}

/** Computes critical-path priorities (own estimated duration + deepest downstream chain). */
export function computePriorities(
  packages: readonly BuildablePackage[],
  timings: Readonly<Record<string, number>>
): Map<string, number> {
  const byDir = new Map(packages.map((p) => [p.dir, p]));
  const memo = new Map<string, number>();

  const defaultWeight = (pkg: BuildablePackage): number => {
    if (pkg.buildScript.includes('vite')) return 3000;
    if (pkg.buildScript.includes('cdn-build')) return 2000;
    if (pkg.dir === 'packages/core') return 1500;
    return 500;
  };

  const height = (dir: string): number => {
    const cached = memo.get(dir);
    if (cached !== undefined) return cached;
    const pkg = byDir.get(dir)!;
    const own = timings[dir] ?? defaultWeight(pkg);
    let maxChild = 0;
    for (const child of pkg.dependents) {
      const h = height(child);
      if (h > maxChild) maxChild = h;
    }
    const total = own + maxChild;
    memo.set(dir, total);
    return total;
  };

  for (const pkg of packages) height(pkg.dir);
  return memo;
}

// --- Sound content-hash caching ---

function hashFileInto(hash: ReturnType<typeof createHash>, label: string, absPath: string): void {
  if (!existsSync(absPath)) return;
  hash.update(label);
  hash.update('\0');
  hash.update(readFileSync(absPath));
  hash.update('\0');
}

function collectFiles(
  dir: string,
  relPrefix: string,
  options: { readonly skipDirs?: ReadonlySet<string>; readonly excludeSpecs?: boolean },
  out: string[]
): void {
  const entries = safeReaddir(dir).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    if (options.skipDirs?.has(entry.name)) continue;
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectFiles(full, rel, options, out);
    else if (entry.isFile() && !(options.excludeSpecs && SPEC_FILE.test(entry.name))) out.push(rel);
  }
}

function computeGlobalHash(root: string): string {
  const hash = createHash('sha256');
  hash.update(`v${CACHE_VERSION}\0`);
  for (const file of ['tsconfig.json', 'pnpm-lock.yaml', 'package.json']) {
    hashFileInto(hash, file, join(root, file));
  }
  return hash.digest('hex');
}

const ROOT_CONFIG_FILE =
  /^(?:package\.json|tsconfig.*\.json|vite\.config\..*|index\.html|workspace\.yaml)$/;
const SOURCE_FOLDERS: readonly (readonly [dir: string, excludeSpecs: boolean])[] = [
  ['src', true],
  ['scripts', true],
  ['public', false],
];

function hashNestedSources(hash: ReturnType<typeof createHash>, pkgDir: string): void {
  const nested: string[] = [];
  for (const [sub, excludeSpecs] of SOURCE_FOLDERS) {
    const dir = join(pkgDir, sub);
    if (existsSync(dir))
      collectFiles(dir, sub, { skipDirs: SKIP_SOURCE_DIRS, excludeSpecs }, nested);
  }
  for (const rel of nested) hashFileInto(hash, rel, join(pkgDir, rel));
}

function computeInputHash(
  root: string,
  pkg: BuildablePackage,
  globalHash: string,
  depHashes: ReadonlyMap<string, PackageHashes>
): string {
  const pkgDir = join(root, pkg.dir);
  const hash = createHash('sha256');
  hash.update(`v${CACHE_VERSION}\0${globalHash}\0${pkg.buildScript}\0`);

  const rootEntries = safeReaddir(pkgDir)
    .filter((e) => e.isFile() && ROOT_CONFIG_FILE.test(e.name))
    .map((e) => e.name)
    .sort();
  for (const name of rootEntries) hashFileInto(hash, name, join(pkgDir, name));
  hashNestedSources(hash, pkgDir);

  // `packages/mermaid/scripts/cdn-build.ts` imports `packages/bench/src/stable-chunks.ts`.
  if (pkg.dir === 'packages/mermaid') {
    hashFileInto(
      hash,
      '../bench/src/stable-chunks.ts',
      join(root, 'packages', 'bench', 'src', 'stable-chunks.ts')
    );
  }

  for (const depDir of pkg.deps) {
    const dep = depHashes.get(depDir);
    hash.update(`dep:${depDir}\0${dep?.outputHash ?? ''}\0`);
    if (pkg.bundlesSources) hash.update(`src:${dep?.inputHash ?? ''}\0`);
  }
  return hash.digest('hex');
}

function listDistEntries(distDir: string): DistEntry[] {
  const files: string[] = [];
  collectFiles(distDir, '', {}, files);
  return files.map((path) => {
    const st = statSync(join(distDir, path));
    return { path, size: st.size, mtimeMs: st.mtimeMs };
  });
}

function scanDist(pkgDir: string): { readonly entries: DistEntry[]; readonly outputHash: string } {
  const distDir = join(pkgDir, 'dist');
  if (!existsSync(distDir)) return { entries: [], outputHash: '' };
  const entries = listDistEntries(distDir);
  const hash = createHash('sha256');
  for (const entry of entries) {
    hash.update(`${entry.path}\0${entry.size}\0`);
    hash.update(readFileSync(join(distDir, entry.path)));
    hash.update('\0');
  }
  return { entries, outputHash: hash.digest('hex') };
}

function verifyDistOutputs(pkgDir: string, expected: readonly DistEntry[]): boolean {
  if (expected.length === 0) return false;
  const distDir = join(pkgDir, 'dist');
  if (!existsSync(distDir)) return false;
  const actual = listDistEntries(distDir);
  if (actual.length !== expected.length) return false;
  return actual.every((a, i) => {
    const e = expected[i]!;
    return a.path === e.path && a.size === e.size && a.mtimeMs === e.mtimeMs;
  });
}

function cacheFilePath(cacheDir: string, pkgDir: string): string {
  return join(cacheDir, `${pkgDir.replaceAll('/', '__')}.json`);
}

function readCache(cacheDir: string, pkgDir: string): CacheRecord | undefined {
  const file = cacheFilePath(cacheDir, pkgDir);
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as CacheRecord;
  } catch {
    return undefined;
  }
}

function writeCache(cacheDir: string, pkgDir: string, record: CacheRecord): void {
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(cacheFilePath(cacheDir, pkgDir), JSON.stringify(record) + '\n');
}

// --- Configuration helpers ---

/** Default cache directory: respects `MERMAID_BUILD_CACHE_DIR`. */
export function defaultBuildCacheDir(
  root: string = ROOT,
  env: Readonly<Record<string, string | undefined>> = process.env
): string {
  return env.MERMAID_BUILD_CACHE_DIR || join(root, 'node_modules', '.cache', 'build');
}

/** Default build concurrency: respects `MERMAID_BUILD_LANES`, else all available cores. */
export function buildLanes(
  env: Readonly<Record<string, string | undefined>> = process.env,
  cores: number = availableParallelism()
): number {
  const raw = env.MERMAID_BUILD_LANES;
  if (raw) {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return Math.max(1, cores);
}

// --- Step execution ---

function envWithNodeBin(root: string, pkgAbsDir: string): NodeJS.ProcessEnv {
  const bins = [join(pkgAbsDir, 'node_modules', '.bin'), join(root, 'node_modules', '.bin')];
  const current = process.env.PATH ?? '';
  return { ...process.env, PATH: [...bins, current].filter(Boolean).join(delimiter) };
}

async function runBuildStep(
  part: string,
  root: string,
  pkgAbsDir: string,
  color: boolean,
  getPool: () => TsWorkerPool
): Promise<{ readonly ok: boolean; readonly output: string }> {
  const tscMatch = TSC_PROJECT.exec(part);
  if (tscMatch?.[1]) {
    const res = await getPool().run({
      mode: 'emit',
      cwd: pkgAbsDir,
      project: tscMatch[1],
      color,
    });
    return { ok: res.ok, output: res.output };
  }
  const finished = await runProcess('sh', ['-c', part], {
    cwd: pkgAbsDir,
    env: envWithNodeBin(root, pkgAbsDir),
  });
  return { ok: finished.code === 0, output: finished.output };
}

async function executePackageBuild(
  pkg: BuildablePackage,
  root: string,
  color: boolean,
  getPool: () => TsWorkerPool
): Promise<{ readonly ok: boolean; readonly output: string }> {
  const pkgAbsDir = resolve(root, pkg.dir);
  rmSync(join(pkgAbsDir, 'dist'), { recursive: true, force: true });
  const parts = pkg.buildScript
    .split('&&')
    .map((p) => p.trim())
    .filter(Boolean);

  // `packages/mermaid` runs `tsc` (`dist/*.js`, `dist/*.d.ts`) and `cdn-build.ts` (`dist/chunks/`,
  // `dist/mermaid.*.mjs`, `dist/mermaid.min.js`), which write completely disjoint files.
  if (parts.length === 2 && TSC_PROJECT.test(parts[0]!) && CDN_BUILD_STEP.test(parts[1]!)) {
    const [a, b] = await Promise.all([
      runBuildStep(parts[0]!, root, pkgAbsDir, color, getPool),
      runBuildStep(parts[1]!, root, pkgAbsDir, color, getPool),
    ]);
    return {
      ok: a.ok && b.ok,
      output: [a.output.trimEnd(), b.output.trimEnd()].filter(Boolean).join('\n'),
    };
  }

  const outputs: string[] = [];
  for (const part of parts) {
    const res = await runBuildStep(part, root, pkgAbsDir, color, getPool);
    if (res.output.trim()) outputs.push(res.output.trimEnd());
    if (!res.ok) return { ok: false, output: outputs.join('\n') };
  }
  return { ok: true, output: outputs.join('\n') };
}

// --- Topological parallel runner ---

/** Runs all buildable workspace packages in topological order with incremental caching. */
export async function runBuild(options: BuildOptions = {}): Promise<BuildSummary> {
  const start = performance.now();
  const root = options.root ?? ROOT;
  const cacheDir = options.cacheDir ?? defaultBuildCacheDir(root);
  const lanes = Math.max(1, options.lanes ?? buildLanes());
  const color = options.color ?? false;
  const force =
    options.force ??
    (process.env.MERMAID_BUILD_FORCE === '1' || process.env.MERMAID_BUILD_FORCE === 'true');

  const packages = discoverBuildablePackages(root);
  const prevTimings = loadTimings(cacheDir);
  const nextTimings: Record<string, number> = { ...prevTimings };
  const priorities = computePriorities(packages, prevTimings);
  const globalHash = computeGlobalHash(root);

  const byDir = new Map(packages.map((p) => [p.dir, p]));
  const remainingDeps = new Map(packages.map((p) => [p.dir, p.deps.length]));
  const completedHashes = new Map<string, PackageHashes>();
  const failedDirs = new Set<string>();
  const results: BuildPackageResult[] = [];

  let workerPool: TsWorkerPool | undefined;
  const getPool = (): TsWorkerPool => {
    workerPool ??= new TsWorkerPool(Math.min(lanes, 12));
    return workerPool;
  };

  const ready = packages
    .filter((p) => p.deps.length === 0)
    .sort((a, b) => (priorities.get(b.dir) ?? 0) - (priorities.get(a.dir) ?? 0));

  const pushReady = (pkg: BuildablePackage): void => {
    const p = priorities.get(pkg.dir) ?? 0;
    let idx = ready.findIndex((item) => (priorities.get(item.dir) ?? 0) < p);
    if (idx === -1) idx = ready.length;
    ready.splice(idx, 0, pkg);
  };

  const runOne = async (pkg: BuildablePackage): Promise<BuildPackageResult> => {
    const t0 = performance.now();
    const pkgAbsDir = resolve(root, pkg.dir);
    const inputHash = computeInputHash(root, pkg, globalHash, completedHashes);

    if (!force) {
      const cached = readCache(cacheDir, pkg.dir);
      if (
        cached &&
        cached.version === CACHE_VERSION &&
        cached.inputHash === inputHash &&
        verifyDistOutputs(pkgAbsDir, cached.outputs)
      ) {
        completedHashes.set(pkg.dir, { inputHash, outputHash: cached.outputHash });
        return {
          pkg,
          ok: true,
          cached: true,
          skipped: false,
          output: '',
          ms: performance.now() - t0,
        };
      }
    }

    const res = await executePackageBuild(pkg, root, color, getPool);
    const ms = performance.now() - t0;
    if (!res.ok) {
      return { pkg, ok: false, cached: false, skipped: false, output: res.output, ms };
    }
    const { entries, outputHash } = scanDist(pkgAbsDir);
    writeCache(cacheDir, pkg.dir, {
      version: CACHE_VERSION,
      inputHash,
      outputHash,
      outputs: entries,
    });
    nextTimings[pkg.dir] = Math.round(ms);
    completedHashes.set(pkg.dir, { inputHash, outputHash });
    return { pkg, ok: true, cached: false, skipped: false, output: res.output, ms };
  };

  const skipSubtree = (rootDir: string): void => {
    const queue = [...(byDir.get(rootDir)?.dependents ?? [])];
    while (queue.length > 0) {
      const dir = queue.shift()!;
      if (failedDirs.has(dir)) continue;
      failedDirs.add(dir);
      results.push({
        pkg: byDir.get(dir)!,
        ok: false,
        cached: false,
        skipped: true,
        output: `Skipped because dependency ${rootDir} failed`,
        ms: 0,
      });
      queue.push(...(byDir.get(dir)?.dependents ?? []));
    }
  };

  try {
    await new Promise<void>((done) => {
      let active = 0;
      const pump = (): void => {
        while (active < lanes && ready.length > 0) {
          const pkg = ready.shift()!;
          if (failedDirs.has(pkg.dir)) continue;
          active++;
          void runOne(pkg).then((result) => {
            active--;
            results.push(result);
            if (result.ok) {
              for (const depDir of pkg.dependents) {
                if (failedDirs.has(depDir)) continue;
                const rem = (remainingDeps.get(depDir) ?? 1) - 1;
                remainingDeps.set(depDir, rem);
                if (rem === 0) pushReady(byDir.get(depDir)!);
              }
            } else {
              failedDirs.add(pkg.dir);
              skipSubtree(pkg.dir);
            }
            if (active === 0 && ready.length === 0) done();
            else pump();
            return result;
          });
        }
        if (active === 0 && ready.length === 0) done();
      };
      pump();
    });
  } finally {
    await workerPool?.close();
  }

  saveTimings(cacheDir, nextTimings);
  const built = results.filter((r) => r.ok && !r.cached).length;
  const cached = results.filter((r) => r.ok && r.cached).length;
  const skipped = results.filter((r) => r.skipped).length;
  const failed = results.filter((r) => !r.ok && !r.skipped).length;

  return {
    ok: failed === 0 && skipped === 0,
    total: packages.length,
    built,
    cached,
    failed,
    skipped,
    lanes,
    seconds: (performance.now() - start) / 1000,
    results,
  };
}
