/**
 * Helpers for `rehearse-cli.ts`: async subprocess execution, working-tree and build-output copy,
 * local Verdaccio lifecycle, esbuild bundle sizing, and buffered per-scenario check recording.
 */
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { staticClosure } from '../../../packages/bench/src/stable-chunks.ts';

const execFileAsync = promisify(execFile);
const VERDACCIO = 'verdaccio@6.1.6';

export interface BundleMetrics {
  initial: number;
  lazy: number;
}

export interface Recorder {
  check(name: string, f: () => string | void): void;
  checkAsync(name: string, f: () => Promise<string | void>): Promise<void>;
  flush(heading?: string): void;
}

export const log = (s: string): boolean => process.stdout.write(`${s}\n`);
export const step = (s: string): boolean => log(`\n▶ ${s}`);
export const kb = (n: number): string => `${(n / 1024).toFixed(1)} KB gz`;

export function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

/** Creates a check recorder that either writes immediately or buffers lines for ordered flushing. */
export function createRecorder(failures: string[], direct = false): Recorder {
  const lines: string[] = [];
  const emit = (line: string) => {
    if (direct) log(line);
    else lines.push(line);
  };
  const pass = (name: string, detail: string | void) =>
    emit(`  ✔ ${name}${detail ? `: ${detail}` : ''}`);
  const fail = (name: string, e: unknown) => {
    failures.push(name);
    emit(`  ✘ ${name}\n${(e as Error).message.replace(/^/gm, '    ')}`);
  };
  return {
    check(name, f) {
      try {
        pass(name, f());
      } catch (e) {
        fail(name, e);
      }
    },
    async checkAsync(name, f) {
      try {
        pass(name, await f());
      } catch (e) {
        fail(name, e);
      }
    },
    flush(heading) {
      if (heading) step(heading);
      for (const line of lines) log(line);
    },
  };
}

/** Runs a command asynchronously, returning stdout; output goes to the error only on failure. */
export async function runAsync(
  cmd: string,
  argv: string[],
  cwd: string,
  env: NodeJS.ProcessEnv = {}
): Promise<string> {
  try {
    const { stdout } = await execFileAsync(cmd, argv, {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, ...env },
      maxBuffer: 64 * 1024 * 1024,
    });
    return stdout;
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string };
    throw new Error(
      `${cmd} ${argv.join(' ')} (in ${cwd}) failed:\n${err.stdout ?? ''}${err.stderr ?? ''}`
    );
  }
}

function copyTrackedFile(src: string, dest: string): void {
  try {
    copyFileSync(src, dest);
  } catch (e) {
    // A tracked file deleted in the working tree is not part of it.
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
}

/** The working tree as git sees it, without ignored files (`node_modules`, `dist`). */
export async function copyWorkingTree(root: string, to: string): Promise<void> {
  const files = (
    await runAsync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], root)
  )
    .split('\0')
    .filter(Boolean);
  const dirs = new Set<string>();
  for (const f of files) {
    const dir = dirname(join(to, f));
    if (!dirs.has(dir)) {
      mkdirSync(dir, { recursive: true });
      dirs.add(dir);
    }
    copyTrackedFile(join(root, f), join(to, f));
  }
}

function copyDirIfExists(src: string, dest: string): void {
  if (existsSync(src)) cpSync(src, dest, { recursive: true, preserveTimestamps: true });
}

/** Copies existing `packages/<pkg>/dist` and the incremental build cache into `to` (preserving timestamps). */
export function copyBuildOutputs(root: string, to: string): void {
  const packagesDir = join(root, 'packages');
  const pkgDirs = readdirSync(packagesDir, { withFileTypes: true }).filter((e) => e.isDirectory());
  for (const entry of pkgDirs) {
    copyDirIfExists(
      join(packagesDir, entry.name, 'dist'),
      join(to, 'packages', entry.name, 'dist')
    );
  }
  copyDirIfExists(
    join(root, 'node_modules', '.cache', 'build'),
    join(to, 'node_modules', '.cache', 'build')
  );
}

async function waitForVerdaccio(registry: string): Promise<void> {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${registry}-/ping`)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Verdaccio did not start on ${registry}`);
}

export function startVerdaccio(
  dir: string,
  port: number,
  registry: string
): { proc: ChildProcess; ready: Promise<string> } {
  mkdirSync(dir, { recursive: true });
  const config = join(dir, 'config.yaml');
  writeFileSync(
    config,
    [
      `storage: ${join(dir, 'storage')}`,
      'auth:',
      '  htpasswd:',
      `    file: ${join(dir, 'htpasswd')}`,
      'uplinks:',
      '  npmjs:',
      '    url: https://registry.npmjs.org/',
      'packages:',
      "  '**':",
      '    access: $all',
      '    publish: $authenticated',
      '    proxy: npmjs',
      'log: { type: stdout, format: pretty, level: error }',
      '',
    ].join('\n')
  );
  const proc = spawn('npx', ['--yes', VERDACCIO, '--config', config, '--listen', String(port)], {
    stdio: 'ignore',
    detached: true,
  });
  const ready = (async () => {
    await waitForVerdaccio(registry);
    const res = await fetch(`${registry}-/user/org.couchdb.user:rehearsal`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'rehearsal', password: 'rehearsal' }),
    });
    const { token } = (await res.json()) as { token?: string };
    assert(token, `Verdaccio gave no token (${res.status})`);
    return token;
  })();
  return { proc, ready };
}

export function stopVerdaccio(proc: ChildProcess | undefined): void {
  if (proc?.pid !== undefined) {
    try {
      process.kill(-proc.pid);
    } catch {
      // already gone
    }
  }
}

export async function bundleSize(dir: string, entry: string): Promise<BundleMetrics> {
  const outdir = join(dir, 'out', entry.replace(/\.mjs$/, ''));
  const result = await build({
    absWorkingDir: dir,
    entryPoints: [entry],
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'browser',
    minify: true,
    outdir,
    metafile: true,
    logLevel: 'silent',
  });
  const outputs = result.metafile.outputs;
  const entryOut = Object.keys(outputs).find((k) => outputs[k]!.entryPoint === entry)!;
  const eager = new Set(staticClosure(result.metafile, entryOut));
  let initial = 0;
  let lazy = 0;
  for (const file of Object.keys(outputs)) {
    if (!file.endsWith('.js')) continue;
    const gz = gzipSync(readFileSync(join(dir, file))).length;
    if (eager.has(file)) initial += gz;
    else lazy += gz;
  }
  return { initial, lazy };
}

/** Waits for every promise to settle before rethrowing the first rejection (if any). */
export async function allSettledOrThrow<T extends readonly unknown[]>(promises: {
  readonly [K in keyof T]: Promise<T[K]>;
}): Promise<T> {
  const results = await Promise.allSettled(promises);
  const rejected = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (rejected !== undefined) throw rejected.reason;
  return results.map((r) => (r as PromiseFulfilledResult<unknown>).value) as unknown as T;
}

export type TagLookup =
  | { tags: Partial<Record<string, string>>; error?: undefined }
  | { error: unknown };

export async function fetchDistTagsSafe(registry: string, name: string): Promise<TagLookup> {
  try {
    const res = await fetch(`${registry}${encodeURIComponent(name)}`, {
      headers: { accept: 'application/vnd.npm.install-v1+json' },
    });
    assert(res.ok, `GET ${name} failed with HTTP ${res.status}`);
    const data = (await res.json()) as { 'dist-tags'?: Partial<Record<string, string>> };
    return { tags: data['dist-tags'] ?? {} };
  } catch (error) {
    return { error };
  }
}

export function unwrapTags(lookup: TagLookup): Partial<Record<string, string>> {
  if ('error' in lookup) throw lookup.error;
  return lookup.tags;
}
