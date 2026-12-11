/**
 * Pooled incremental TypeScript typecheck across the monorepo.
 *
 * Replaces `tsc -p tools/tsconfig.json && tsc -p e2e/dom/tsconfig.json && pnpm -r --parallel run typecheck`:
 * - Discovers all workspace packages directly from `pnpm-workspace.yaml` via `node:fs` (no `pnpm ls`).
 * - Runs every `tsc -p <project>` step inside a bounded pool of persistent Node child processes
 *   (`typecheck-worker.ts`), loading `typescript` once per worker while creating a fresh isolated
 *   incremental `CompilerHost` and `Program` per project.
 * - Persists `.tsbuildinfo` files under `node_modules/.cache/tsc/` (never emitting `.js`/`.d.ts`)
 *   and schedules the heaviest projects first using cached timings.
 * - Falls back to running any non-`tsc -p` typecheck command as a subprocess so nothing is skipped.
 */
import { fork, type ChildProcess } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  type Dirent,
} from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'js-yaml';
import { ROOT } from './diagrams.ts';
import { pool, runProcess } from './parallel.ts';
import type {
  TsWorkerMode,
  TsWorkerRequest,
  TsWorkerResponse,
  TsWorkerShutdown,
} from './typecheck-worker.ts';

export const DEFAULT_ROOT_PROJECTS: readonly string[] = [
  'tools/tsconfig.json',
  'e2e/dom/tsconfig.json',
];

const WORKER_PATH = fileURLToPath(new URL('./typecheck-worker.ts', import.meta.url));
const TSC_PROJECT = /^tsc\s+-p\s+(\S+)$/;
const MAX_DEFAULT_LANES = 12;

export interface PackageManifest {
  readonly name?: string;
  readonly scripts?: Readonly<Record<string, string>>;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
  readonly optionalDependencies?: Readonly<Record<string, string>>;
}

export interface WorkspacePackageInfo {
  /** Workspace-relative directory using `/` separators. */
  readonly dir: string;
  readonly name: string;
  readonly manifest: PackageManifest;
}

export interface TscTypecheckStep {
  readonly kind: 'tsc';
  /** Directory relative to workspace root (`.` for root projects). */
  readonly cwd: string;
  /** `-p` argument, relative to `cwd`. */
  readonly project: string;
  /** Unique filename stem for `.tsbuildinfo` inside the cache directory. */
  readonly buildInfo: string;
  readonly label: string;
}

export interface CommandTypecheckStep {
  readonly kind: 'command';
  readonly cwd: string;
  readonly command: string;
  readonly label: string;
}

export type TypecheckStep = TscTypecheckStep | CommandTypecheckStep;

export interface TypecheckStepResult {
  readonly step: TypecheckStep;
  readonly ok: boolean;
  readonly output: string;
  readonly ms: number;
}

export interface TypecheckOptions {
  readonly root?: string;
  readonly cacheDir?: string;
  readonly lanes?: number;
  readonly color?: boolean;
  readonly rootProjects?: readonly string[];
}

export interface TypecheckSummary {
  readonly ok: boolean;
  readonly total: number;
  readonly passed: number;
  readonly failed: number;
  readonly lanes: number;
  readonly seconds: number;
  readonly results: readonly TypecheckStepResult[];
}

// --- Workspace discovery from pnpm-workspace.yaml ---

const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', 'coverage']);

function matchSegment(pattern: string, name: string): boolean {
  if (pattern === '*') return true;
  if (!pattern.includes('*')) return pattern === name;
  const escaped = pattern.replaceAll(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*');
  return new RegExp(`^${escaped}$`).test(name);
}

function joinRel(rel: string, name: string): string {
  return rel ? `${rel}/${name}` : name;
}

function expandFolders(
  base: string,
  segments: readonly string[],
  rel: string,
  out: string[],
  filter?: (name: string) => boolean
): void {
  for (const entry of safeReaddir(base)) {
    if (!entry.isDirectory() || SKIP_DIRS.has(entry.name)) continue;
    if (filter && !filter(entry.name)) continue;
    expandSegments(join(base, entry.name), segments, joinRel(rel, entry.name), out);
  }
}

function expandSegments(
  base: string,
  segments: readonly string[],
  rel: string,
  out: string[]
): void {
  if (segments.length === 0) {
    if (existsSync(join(base, 'package.json'))) out.push(rel);
    return;
  }
  const [head, ...tail] = segments;
  if (head === '**') {
    expandSegments(base, tail, rel, out);
    expandFolders(base, segments, rel, out);
    return;
  }
  if (!head!.includes('*')) {
    const next = join(base, head!);
    if (existsSync(next)) expandSegments(next, tail, joinRel(rel, head!), out);
    return;
  }
  expandFolders(base, tail, rel, out, (name) => matchSegment(head!, name));
}

export function safeReaddir(dir: string): Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function matchesGlob(pattern: string, path: string): boolean {
  const regex = pattern
    .replaceAll(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replaceAll('**/', '(?:.+/)?')
    .replaceAll('**', '.*')
    .replaceAll('*', '[^/]*');
  return new RegExp(`^${regex}$`).test(path);
}

/**
 * Discovers every workspace package listed by `pnpm-workspace.yaml` using `node:fs` alone.
 * Returns packages sorted by workspace-relative directory.
 */
export function discoverWorkspacePackages(root: string = ROOT): WorkspacePackageInfo[] {
  const yamlPath = join(root, 'pnpm-workspace.yaml');
  const parsed = load(readFileSync(yamlPath, 'utf8')) as
    | { packages?: readonly string[] }
    | undefined;
  const patterns = parsed?.packages ?? [];
  const included = new Set<string>();
  const excluded: string[] = [];

  for (const raw of patterns) {
    const pattern = raw.replace(/\/+$/, '');
    if (pattern.startsWith('!')) {
      excluded.push(pattern.slice(1));
      continue;
    }
    const matches: string[] = [];
    expandSegments(root, pattern.split('/').filter(Boolean), '', matches);
    for (const dir of matches) included.add(dir);
  }

  const dirs = [...included]
    .filter((dir) => !excluded.some((ex) => matchesGlob(ex, dir)))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  return dirs.map((dir) => {
    const manifest = JSON.parse(
      readFileSync(join(root, dir, 'package.json'), 'utf8')
    ) as PackageManifest;
    return { dir, name: manifest.name ?? dir, manifest };
  });
}

// --- Step discovery & scheduling ---

function buildInfoName(cwd: string, project: string): string {
  const raw = cwd === '.' ? project : `${cwd}/${project}`;
  return raw.replaceAll('\\', '/').replaceAll('..', 'up').replaceAll('/', '__');
}

function parseRootProjects(root: string, explicit?: readonly string[]): readonly string[] {
  if (explicit) return explicit;
  const rootPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as PackageManifest;
  const script = rootPkg.scripts?.typecheck ?? '';
  const fromScript: string[] = [];
  for (const part of script.split('&&')) {
    const match = TSC_PROJECT.exec(part.trim());
    if (match?.[1]) fromScript.push(match[1]);
  }
  return fromScript.length > 0 ? fromScript : DEFAULT_ROOT_PROJECTS;
}

function stepForPart(dir: string, part: string): TypecheckStep {
  const match = TSC_PROJECT.exec(part);
  if (match?.[1]) {
    const project = match[1];
    return {
      kind: 'tsc',
      cwd: dir,
      project,
      buildInfo: buildInfoName(dir, project),
      label: project === 'tsconfig.json' ? dir : `${dir} (${project})`,
    };
  }
  return { kind: 'command', cwd: dir, command: part, label: `${dir}: ${part}` };
}

function packageTypecheckSteps(pkg: WorkspacePackageInfo): TypecheckStep[] {
  const script = pkg.manifest.scripts?.typecheck;
  if (!script) return [];
  return script
    .split('&&')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => stepForPart(pkg.dir, part));
}

/**
 * Discovers every typecheck step: root tsconfig projects plus every workspace package's
 * `scripts.typecheck` (split on `&&`; plain `tsc -p <project>` runs in the worker pool, and any
 * other command falls back to a subprocess so nothing can be silently skipped).
 */
export function discoverTypecheckSteps(
  root: string = ROOT,
  rootProjects?: readonly string[]
): TypecheckStep[] {
  const rootSteps: TypecheckStep[] = parseRootProjects(root, rootProjects).map((project) => ({
    kind: 'tsc',
    cwd: '.',
    project,
    buildInfo: buildInfoName('.', project),
    label: project,
  }));
  return [...rootSteps, ...discoverWorkspacePackages(root).flatMap(packageTypecheckSteps)];
}

const COLD_WEIGHT_HINTS: Readonly<Record<string, number>> = {
  'packages/conformance': 10_000,
  'packages/layout-tala': 8_000,
  'packages/dev': 7_000,
  'packages/bench': 6_000,
  'packages/mermaid': 5_000,
  'packages/core': 4_500,
  'packages/language-service': 4_000,
  'e2e/dom/tsconfig.json': 3_500,
  'tools/tsconfig.json': 3_000,
};

function countTsFiles(dir: string, depth = 0): number {
  if (depth > 4) return 0;
  let count = 0;
  for (const entry of safeReaddir(dir)) {
    if (SKIP_DIRS.has(entry.name) || entry.name === 'generated') continue;
    if (entry.isDirectory()) count += countTsFiles(join(dir, entry.name), depth + 1);
    else if (entry.name.endsWith('.ts')) count++;
  }
  return count;
}

export function loadTimings(cacheDir: string): Record<string, number> {
  const file = join(cacheDir, 'timings.json');
  if (!existsSync(file)) return {};
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, number>;
    }
  } catch {
    // Ignore corrupted cache file.
  }
  return {};
}

export function saveTimings(cacheDir: string, timings: Readonly<Record<string, number>>): void {
  try {
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(join(cacheDir, 'timings.json'), JSON.stringify(timings, null, 2) + '\n');
  } catch {
    // Best-effort timing cache.
  }
}

export function printFailedOutputs(
  items: readonly { readonly label: string; readonly ms: number; readonly output: string }[]
): void {
  for (const item of items) {
    process.stderr.write(`\nFAILED: ${item.label} (${(item.ms / 1000).toFixed(1)} s)\n`);
    if (item.output.trim() !== '') process.stderr.write(`${item.output.trimEnd()}\n`);
  }
}

/** Orders steps longest-first using cached timings, falling back to heavy-project hints + file counts. */
export function orderTypecheckSteps(
  steps: readonly TypecheckStep[],
  root: string,
  timings: Readonly<Record<string, number>>
): TypecheckStep[] {
  const weightOf = (step: TypecheckStep): number => {
    const key = step.kind === 'tsc' ? step.buildInfo : step.label;
    const cached = timings[key];
    if (typeof cached === 'number' && Number.isFinite(cached)) return cached;
    const hint = COLD_WEIGHT_HINTS[step.cwd] ?? COLD_WEIGHT_HINTS[step.label] ?? 0;
    const targetDir =
      step.kind === 'tsc' ? dirname(resolve(root, step.cwd, step.project)) : join(root, step.cwd);
    return hint + countTsFiles(targetDir);
  };
  return steps
    .map((step) => ({ step, weight: weightOf(step) }))
    .sort((a, b) => b.weight - a.weight || (a.step.label < b.step.label ? -1 : 1))
    .map(({ step }) => step);
}

/** Default bounded concurrency: respects `MERMAID_TYPECHECK_LANES`, else `min(cores, 12)`. */
export function typecheckLanes(
  env: Readonly<Record<string, string | undefined>> = process.env,
  cores: number = availableParallelism()
): number {
  const raw = env.MERMAID_TYPECHECK_LANES;
  if (raw) {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return Math.max(1, Math.min(cores, MAX_DEFAULT_LANES));
}

/** Default `.tsbuildinfo` cache directory: respects `MERMAID_TYPECHECK_CACHE_DIR`. */
export function defaultTypecheckCacheDir(
  root: string = ROOT,
  env: Readonly<Record<string, string | undefined>> = process.env
): string {
  return env.MERMAID_TYPECHECK_CACHE_DIR || join(root, 'node_modules', '.cache', 'tsc');
}

// --- Persistent TypeScript worker pool ---

interface PendingJob {
  readonly req: TsWorkerRequest;
  readonly resolve: (res: TsWorkerResponse) => void;
}

interface WorkerSlot {
  readonly child: ChildProcess;
  stderr: string;
  current?: PendingJob;
}

function workerExecArgv(): string[] {
  const features = process.features as { readonly typescript?: string | false };
  return features.typescript ? [] : ['--experimental-strip-types'];
}

/**
 * Bounded pool of persistent Node worker processes (`typecheck-worker.ts`).
 * Each worker loads `typescript` once and runs queued `check` or `emit` jobs one at a time.
 */
export class TsWorkerPool {
  private readonly workers: WorkerSlot[] = [];
  private readonly queue: PendingJob[] = [];
  private nextId = 1;
  private closed = false;

  constructor(size: number) {
    const count = Math.max(1, size);
    const execArgv = workerExecArgv();
    for (let i = 0; i < count; i++) {
      this.workers.push(this.spawnSlot(execArgv));
    }
  }

  private spawnSlot(execArgv: readonly string[]): WorkerSlot {
    const child = fork(WORKER_PATH, [], {
      execArgv: [...execArgv],
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    });
    const slot: WorkerSlot = { child, stderr: '' };
    child.stderr?.on('data', (chunk: Buffer) => {
      slot.stderr += chunk.toString();
    });
    child.on('message', (msg: TsWorkerResponse) => {
      const job = slot.current;
      slot.current = undefined;
      job?.resolve(msg);
      this.dispatch(slot);
    });
    child.on('exit', (code, signal) => {
      const job = slot.current;
      slot.current = undefined;
      if (job) {
        const why = signal ? `signal ${signal}` : `exit code ${String(code)}`;
        const details = slot.stderr.trim() ? `\n${slot.stderr.trim()}` : '';
        job.resolve({
          id: job.req.id,
          ok: false,
          output: `TypeScript worker crashed (${why})${details}\n`,
          ms: 0,
        });
      }
      if (!this.closed && this.queue.length > 0) {
        const idx = this.workers.indexOf(slot);
        if (idx !== -1) {
          const replacement = this.spawnSlot(execArgv);
          this.workers[idx] = replacement;
          this.dispatch(replacement);
        }
      }
    });
    return slot;
  }

  private dispatch(slot: WorkerSlot): void {
    if (this.closed || slot.current || !slot.child.connected) return;
    const next = this.queue.shift();
    if (!next) return;
    slot.current = next;
    slot.stderr = '';
    slot.child.send(next.req);
  }

  /** Queues a single TypeScript `check` or `emit` request on the next available worker. */
  run(job: {
    readonly mode: TsWorkerMode;
    readonly cwd: string;
    readonly project: string;
    readonly buildInfoFile?: string;
    readonly color?: boolean;
  }): Promise<TsWorkerResponse> {
    if (this.closed) {
      return Promise.resolve({ id: 0, ok: false, output: 'Worker pool is closed\n', ms: 0 });
    }
    return new Promise((resolveJob) => {
      const req: TsWorkerRequest = { id: this.nextId++, ...job };
      this.queue.push({ req, resolve: resolveJob });
      const idle = this.workers.find((w) => !w.current && w.child.connected);
      if (idle) this.dispatch(idle);
    });
  }

  /** Gracefully shuts down all worker processes so the parent can exit immediately. */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    const shutdown: TsWorkerShutdown = { shutdown: true };
    await Promise.all(
      this.workers.map(
        (slot) =>
          new Promise<void>((done) => {
            if (slot.child.exitCode !== null || slot.child.signalCode !== null) {
              done();
              return;
            }
            const timer = setTimeout(() => {
              slot.child.kill('SIGKILL');
              done();
            }, 2000);
            slot.child.once('exit', () => {
              clearTimeout(timer);
              done();
            });
            if (slot.child.connected) slot.child.send(shutdown);
            else slot.child.kill();
          })
      )
    );
  }
}

// --- Runner ---

/** Runs all discovered typecheck steps incrementally in a persistent worker pool. */
export async function runTypecheck(options: TypecheckOptions = {}): Promise<TypecheckSummary> {
  const start = performance.now();
  const root = options.root ?? ROOT;
  const cacheDir = options.cacheDir ?? defaultTypecheckCacheDir(root);
  const lanes = Math.max(1, options.lanes ?? typecheckLanes());
  const color = options.color ?? false;

  mkdirSync(cacheDir, { recursive: true });
  const prevTimings = loadTimings(cacheDir);
  const steps = orderTypecheckSteps(
    discoverTypecheckSteps(root, options.rootProjects),
    root,
    prevTimings
  );

  const tscSteps = steps.filter((s): s is TscTypecheckStep => s.kind === 'tsc');
  const cmdSteps = steps.filter((s): s is CommandTypecheckStep => s.kind === 'command');
  const workerCount = Math.min(lanes, Math.max(1, tscSteps.length));

  const results: TypecheckStepResult[] = [];
  const nextTimings: Record<string, number> = { ...prevTimings };

  const workerPool = tscSteps.length > 0 ? new TsWorkerPool(workerCount) : undefined;
  try {
    const tscPromise = workerPool
      ? Promise.all(
          tscSteps.map(async (step): Promise<TypecheckStepResult> => {
            const res = await workerPool.run({
              mode: 'check',
              cwd: resolve(root, step.cwd),
              project: step.project,
              buildInfoFile: join(cacheDir, `${step.buildInfo}.tsbuildinfo`),
              color,
            });
            nextTimings[step.buildInfo] = Math.round(res.ms);
            return { step, ok: res.ok, output: res.output, ms: res.ms };
          })
        )
      : Promise.resolve<TypecheckStepResult[]>([]);

    const cmdPromise =
      cmdSteps.length > 0
        ? pool(cmdSteps, lanes, async (step): Promise<TypecheckStepResult> => {
            const t0 = performance.now();
            const finished = await runProcess('sh', ['-c', step.command], {
              cwd: resolve(root, step.cwd),
            });
            const ms = performance.now() - t0;
            nextTimings[step.label] = Math.round(ms);
            return { step, ok: finished.code === 0, output: finished.output, ms };
          })
        : Promise.resolve<TypecheckStepResult[]>([]);

    const [tscResults, cmdResults] = await Promise.all([tscPromise, cmdPromise]);
    results.push(...tscResults, ...cmdResults);
  } finally {
    await workerPool?.close();
  }

  saveTimings(cacheDir, nextTimings);
  const failed = results.filter((r) => !r.ok).length;
  return {
    ok: failed === 0,
    total: results.length,
    passed: results.length - failed,
    failed,
    lanes: workerCount,
    seconds: (performance.now() - start) / 1000,
    results,
  };
}
