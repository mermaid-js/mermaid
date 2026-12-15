/**
 * Pack and publish the workspace's published packages (R-REL-2, R-REL-3), following the
 * publish-fork procedure: `pnpm pack` (it rewrites `workspace:` ranges), rewrite the manifest
 * for the target registry, run the workspace-leak gate on the tarball, then `npm publish
 * <tarball>` with an explicit dist-tag. A directory is never published.
 */
import { execFile } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { pool } from '../../workspace/parallel.ts';
import type { PackedManifest, Target } from './manifest.ts';
import {
  DIST_TAG,
  assertPrereleaseVersion,
  danglingExports,
  inexactWorkspaceRanges,
  privateName,
  publishManifest,
  sourceMapEntries,
  testSupportEntries,
  workspaceLeaks,
} from './manifest.ts';

const execFileAsync = promisify(execFile);
const HTTP_TIMEOUT_MS = 15_000;
const DEFAULT_PACK_LANES = () => Math.max(1, Math.min(availableParallelism(), 8));
const DEFAULT_CHECK_LANES = 16;
const DEFAULT_PUBLISH_CONCURRENCY = 4;

/** Every file under `dir`, relative to it, with `/` separators. */
function filesUnder(dir: string, prefix = ''): string[] {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((entry) => {
    const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    return entry.isDirectory() ? filesUnder(dir, path) : [path];
  });
}

export interface Registry {
  target: Target;
  url: string;
}

export const REGISTRIES = {
  /** GitHub Packages, scope `@mermaid-chart` (D28). */
  private: { target: 'private', url: 'https://npm.pkg.github.com/' },
  public: { target: 'public', url: 'https://registry.npmjs.org/' },
} as const satisfies Record<Target, Registry>;

export interface PackedTarball {
  name: string;
  version: string;
  tarball: string;
  /** Workspace package names (in the target scope) this tarball depends on. */
  deps?: readonly string[];
}

interface WorkspacePackage {
  dir: string;
  manifest: PackedManifest & { private?: boolean };
}

/** Published (non-private) packages under `packages/`, each after the workspace packages it uses. */
export function publishedPackages(root: string): WorkspacePackage[] {
  const all = readdirSync(join(root, 'packages'))
    .map((name) => join(root, 'packages', name))
    .filter((dir) => existsSync(join(dir, 'package.json')))
    .map((dir) => ({
      dir,
      manifest: JSON.parse(
        readFileSync(join(dir, 'package.json'), 'utf8')
      ) as WorkspacePackage['manifest'],
    }))
    .filter((p) => !p.manifest.private)
    .sort((a, b) => a.manifest.name.localeCompare(b.manifest.name));
  const byName = new Map(all.map((p) => [p.manifest.name, p]));
  const ordered: WorkspacePackage[] = [];
  const visit = (p: WorkspacePackage) => {
    if (ordered.includes(p)) return;
    const { dependencies = {}, peerDependencies = {} } = p.manifest;
    for (const dep of Object.keys({ ...peerDependencies, ...dependencies })) {
      const d = byName.get(dep);
      if (d !== undefined) visit(d);
    }
    ordered.push(p);
  };
  all.forEach(visit);
  return ordered;
}

function validateAndRewritePacked(
  root: string,
  work: string,
  opts: {
    target: Target;
    workspace: readonly string[];
    versions: ReadonlyMap<string, string>;
  }
): PackedManifest {
  const manifestPath = join(work, 'package', 'package.json');
  const packed = JSON.parse(readFileSync(manifestPath, 'utf8')) as PackedManifest;
  const inexact = inexactWorkspaceRanges(packed, opts.versions);
  if (inexact.length > 0)
    throw new Error(`INEXACT RANGE in ${packed.name}, do not publish:\n${inexact.join('\n')}`);
  // MIT asks for the notice in every copy; the packages have no LICENSE of their own.
  const license = join(work, 'package', 'LICENSE');
  if (!existsSync(license)) copyFileSync(join(root, 'LICENSE'), license);
  const manifest = publishManifest(packed, { target: opts.target, workspace: opts.workspace });
  const leaks = workspaceLeaks(manifest);
  if (leaks.length > 0)
    throw new Error(`WORKSPACE LEAK in ${manifest.name}, do not publish:\n${leaks.join('\n')}`);
  const dangling = danglingExports(manifest);
  if (dangling.length > 0)
    throw new Error(
      `DANGLING EXPORT in ${manifest.name} (no published target), do not publish:\n${dangling.join('\n')}`
    );
  const packageDir = join(work, 'package');
  const entries = filesUnder(packageDir);
  const testSupport = testSupportEntries(manifest, entries);
  if (testSupport.length > 0)
    throw new Error(
      `TEST SUPPORT in ${manifest.name} (a stale dist? rebuild it clean), do not publish:\n${testSupport.join('\n')}`
    );
  const sourceMaps = sourceMapEntries(entries, (entry) =>
    readFileSync(join(packageDir, entry), 'utf8')
  );
  if (sourceMaps.length > 0)
    throw new Error(`SOURCE MAP in ${manifest.name}, do not publish:\n${sourceMaps.join('\n')}`);
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

/**
 * `pnpm pack`s every published package into `outDir` in parallel with its manifest rewritten for
 * `target`. Throws, before anything is written, when a version is not `x.y.z-beta.N` (unless
 * `requirePrerelease` is false) and, per tarball, when a `workspace:` range survives.
 */
export async function packAll(
  root: string,
  opts: { target: Target; outDir: string; requirePrerelease?: boolean; concurrency?: number }
): Promise<PackedTarball[]> {
  const packages = publishedPackages(root);
  if (opts.requirePrerelease !== false)
    packages.forEach((p) => assertPrereleaseVersion(p.manifest));
  const workspace = packages.map((p) => p.manifest.name);
  const workspaceSet = new Set(workspace);
  const versions = new Map(packages.map((p) => [p.manifest.name, p.manifest.version]));
  const toTarget = (name: string) => (opts.target === 'private' ? privateName(name) : name);
  mkdirSync(opts.outDir, { recursive: true });

  const lanes = opts.concurrency ?? DEFAULT_PACK_LANES();
  return pool(packages, lanes, async ({ dir, manifest: pkgManifest }) => {
    const work = mkdtempSync(join(tmpdir(), 'mermaid-pack-'));
    try {
      await execFileAsync('pnpm', ['pack', '--pack-destination', work], {
        cwd: dir,
        maxBuffer: 16 * 1024 * 1024,
      });
      const packedFile = readdirSync(work).find((f) => f.endsWith('.tgz'));
      if (packedFile === undefined) throw new Error(`pnpm pack wrote no tarball for ${dir}`);
      await execFileAsync('tar', ['-xzf', join(work, packedFile), '-C', work]);

      const manifest = validateAndRewritePacked(root, work, {
        target: opts.target,
        workspace,
        versions,
      });

      const tarball = join(
        opts.outDir,
        `${manifest.name.replace(/^@/, '').replace('/', '-')}-${manifest.version}.tgz`
      );
      // macOS tar writes an AppleDouble `._name` entry for every file with extended attributes
      // (e.g. com.apple.provenance) unless COPYFILE_DISABLE is set; GNU tar ignores it.
      await execFileAsync('tar', ['-czf', tarball, '-C', work, 'package'], {
        env: { ...process.env, COPYFILE_DISABLE: '1' },
      });
      const deps = Object.keys({
        ...pkgManifest.peerDependencies,
        ...pkgManifest.dependencies,
      })
        .filter((dep) => workspaceSet.has(dep))
        .map(toTarget);
      return { name: manifest.name, version: manifest.version, tarball, deps };
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
}

/** Runs `npm <args>` and returns stdout; throws when npm exits non-zero. */
export type Exec = (args: string[]) => string;

async function npmAsync(args: string[], env?: NodeJS.ProcessEnv): Promise<string> {
  const { stdout } = await execFileAsync('npm', args, {
    encoding: 'utf8',
    env: env === undefined ? process.env : { ...process.env, ...env },
    maxBuffer: 16 * 1024 * 1024,
  });
  return stdout;
}

/** npm's refusal to publish a version that already exists. */
function alreadyPublished(error: unknown): boolean {
  const e = error as { stderr?: unknown; message?: unknown };
  const text = [e.stderr, e.message].filter((x): x is string => typeof x === 'string').join('\n');
  return /EPUBLISHCONFLICT|cannot publish over (?:the )?previously published version/i.test(text);
}

/** Whether `name@version` is on `registry`; any lookup failure counts as not published. */
function isPublished(exec: Exec, spec: string, registry: string): boolean {
  try {
    return exec(['view', spec, 'version', '--registry', registry]).trim() !== '';
  } catch {
    return false;
  }
}

/** Checks a public npm/Verdaccio registry package metadata directly over HTTP (no `npm` CLI startup). */
async function isPublishedHttp(
  name: string,
  version: string,
  registryUrl: string
): Promise<boolean> {
  const url = `${registryUrl.replace(/\/?$/, '/')}${encodeURIComponent(name)}`;
  try {
    const res = await fetch(url, {
      headers: { accept: 'application/vnd.npm.install-v1+json' },
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { versions?: Record<string, unknown> };
    return Object.hasOwn(data.versions ?? {}, version);
  } catch {
    return false;
  }
}

/**
 * Checks in parallel which of `packages` are not on `registry` yet; returns their `name@version`
 * specs in input order. Uses direct HTTP for public registries and `npm view` for private ones.
 */
export async function findUnpublished(
  packages: readonly Pick<PackedManifest, 'name' | 'version'>[],
  registry: Registry
): Promise<string[]> {
  const checks = await pool(packages, DEFAULT_CHECK_LANES, async (p) => {
    const spec = `${p.name}@${p.version}`;
    if (registry.target === 'public') {
      return { spec, published: await isPublishedHttp(p.name, p.version, registry.url) };
    }
    try {
      const out = await npmAsync(['view', spec, 'version', '--registry', registry.url]);
      return { spec, published: out.trim() !== '' };
    } catch {
      return { spec, published: false };
    }
  });
  return checks.filter((c) => !c.published).map((c) => c.spec);
}

/**
 * Groups `tarballs` into topological waves: every tarball in wave `k` depends only on tarballs in
 * waves `< k`, so a wave can publish concurrently without ever publishing a dependent ahead of its
 * dependencies. Tarballs with no `deps` list keep their original sequential order.
 */
export function publishWaves(tarballs: readonly PackedTarball[]): PackedTarball[][] {
  if (tarballs.length === 0) return [];
  if (tarballs.some((t) => t.deps === undefined)) return tarballs.map((t) => [t]);
  const byName = new Map(tarballs.map((t) => [t.name, t]));
  const levels = new Map<string, number>();
  const visiting = new Set<string>();
  const levelOf = (name: string): number => {
    const cached = levels.get(name);
    if (cached !== undefined) return cached;
    if (visiting.has(name)) return 0;
    visiting.add(name);
    let level = 0;
    for (const dep of byName.get(name)?.deps ?? []) {
      if (byName.has(dep)) level = Math.max(level, levelOf(dep) + 1);
    }
    visiting.delete(name);
    levels.set(name, level);
    return level;
  };
  const waves: PackedTarball[][] = [];
  for (const t of tarballs) {
    const level = levelOf(t.name);
    (waves[level] ??= []).push(t);
  }
  return waves;
}

function buildPublishArgs(
  t: PackedTarball,
  opts: { registry: Registry; provenance?: boolean; otp?: string }
): string[] {
  const { target, url } = opts.registry;
  return [
    'publish',
    t.tarball,
    '--tag',
    DIST_TAG,
    '--registry',
    url,
    ...(target === 'public' ? ['--access', 'public'] : []),
    ...(target === 'public' && opts.provenance !== false ? ['--provenance'] : []),
    ...(opts.otp === undefined ? [] : ['--otp', opts.otp]),
  ];
}

function throwWaveErrors(errors: readonly Error[]): void {
  if (errors.length === 0) return;
  if (errors.length === 1) throw errors[0]!;
  const detail = errors.map((e) => e.message).join('\n---\n');
  throw new Error(`${errors.length} packages failed to publish in this wave:\n${detail}`);
}

async function resolveAlreadyPublished(
  tarballs: readonly PackedTarball[],
  registry: Registry,
  exec?: Exec
): Promise<Set<string>> {
  if (exec !== undefined) {
    return new Set(
      tarballs
        .map((t) => `${t.name}@${t.version}`)
        .filter((spec) => isPublished(exec, spec, registry.url))
    );
  }
  const unpublished = new Set(await findUnpublished(tarballs, registry));
  return new Set(
    tarballs.map((t) => `${t.name}@${t.version}`).filter((spec) => !unpublished.has(spec))
  );
}

/**
 * Publishes the tarballs in topological waves with dist-tag `v13-beta` (`DIST_TAG`). Already
 * published versions are detected up front in parallel and skipped, so a re-run after a partial
 * failure finishes the set instead of failing on the first.
 */
export async function publishAll(
  tarballs: readonly PackedTarball[],
  opts: {
    registry: Registry;
    exec?: Exec;
    dryRun?: boolean;
    /** npm provenance on public publishes (default true); off for a local test registry. */
    provenance?: boolean;
    /** A one-time password for npm accounts with 2FA on publish (manual releases). */
    otp?: string;
    /** Extra environment variables passed to child `npm` processes (merged over `process.env`). */
    env?: NodeJS.ProcessEnv;
    /** Max concurrent publishes within a topological wave (default 4; 1 when `exec` is provided). */
    concurrency?: number;
    /** Receives npm's own output for each publish (`+ name@version`, notices). */
    log?: (npmOutput: string) => void;
  }
): Promise<{ published: string[]; skipped: string[] }> {
  if (opts.dryRun) {
    return { published: tarballs.map((t) => `${t.name}@${t.version}`), skipped: [] };
  }

  const skippedSet = await resolveAlreadyPublished(tarballs, opts.registry, opts.exec);
  const publishedSet = new Set<string>();
  const runNpm =
    opts.exec !== undefined
      ? (args: string[]) => Promise.resolve(opts.exec!(args))
      : (args: string[]) => npmAsync(args, opts.env);
  const concurrency =
    opts.concurrency ?? (opts.exec !== undefined ? 1 : DEFAULT_PUBLISH_CONCURRENCY);

  for (const wave of publishWaves(tarballs)) {
    const pending = wave.filter((t) => !skippedSet.has(`${t.name}@${t.version}`));
    if (pending.length === 0) continue;
    const errors: Error[] = [];
    await pool(pending, concurrency, async (t) => {
      const spec = `${t.name}@${t.version}`;
      try {
        const out = await runNpm(buildPublishArgs(t, opts));
        opts.log?.(out);
        publishedSet.add(spec);
      } catch (e) {
        // Right after a publish the registry's cache can still answer 404 to `npm view`, so a
        // re-run tries again and npm refuses: that version is out, which is all a re-run needs.
        if (alreadyPublished(e)) {
          skippedSet.add(spec);
          return;
        }
        errors.push(e instanceof Error ? e : new Error(String(e)));
      }
    });
    throwWaveErrors(errors);
  }

  const published = tarballs
    .map((t) => `${t.name}@${t.version}`)
    .filter((s) => publishedSet.has(s));
  const skipped = tarballs.map((t) => `${t.name}@${t.version}`).filter((s) => skippedSet.has(s));
  return { published, skipped };
}
