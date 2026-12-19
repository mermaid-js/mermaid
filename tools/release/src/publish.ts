/**
 * Packs the workspace's published packages and checks every tarball (R-REL-2):
 * `pnpm pack` rewrites `workspace:` ranges and the `beforePacking` hook rewrites the manifest,
 * then the gates run on what was packed. `release:check-pack`, the rehearsal and the preview
 * packages use it; `changeset publish` packs the same way when it publishes.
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
} from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { pool } from '../../workspace/parallel.ts';
import type { PackedManifest } from './manifest.ts';
import {
  assertReleaseVersion,
  danglingExports,
  inexactWorkspaceRanges,
  missingExportTargets,
  publishManifest,
  sourceMapEntries,
  testSupportEntries,
  workspaceLeaks,
} from './manifest.ts';

const execFileAsync = promisify(execFile);
const DEFAULT_PACK_LANES = () => Math.max(1, Math.min(availableParallelism(), 8));

/** Every file under `dir`, relative to it, with `/` separators. */
function filesUnder(dir: string, prefix = ''): string[] {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((entry) => {
    const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    return entry.isDirectory() ? filesUnder(dir, path) : [path];
  });
}

export interface PackedTarball {
  name: string;
  version: string;
  tarball: string;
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

function assertEmpty(header: string, problems: readonly string[]): void {
  if (problems.length > 0) throw new Error(`${header}:\n${problems.join('\n')}`);
}

function validatePacked(
  work: string,
  versions: ReadonlyMap<string, string>,
  requireExportTargets: boolean
): PackedManifest {
  const manifestPath = join(work, 'package', 'package.json');
  const packed = JSON.parse(readFileSync(manifestPath, 'utf8')) as PackedManifest;
  // `changeset publish` ships what `pnpm pack` writes, so the hook must have done the rewrite.
  if (JSON.stringify(publishManifest(packed)) !== JSON.stringify(packed))
    throw new Error(
      `UNSTRIPPED MANIFEST in ${packed.name}: the beforePacking hook in .pnpmfile.cjs did not run, do not publish`
    );
  assertEmpty(
    `INEXACT RANGE in ${packed.name}, do not publish`,
    inexactWorkspaceRanges(packed, versions)
  );
  assertEmpty(`WORKSPACE LEAK in ${packed.name}, do not publish`, workspaceLeaks(packed));
  assertEmpty(
    `DANGLING EXPORT in ${packed.name} (no published target), do not publish`,
    danglingExports(packed)
  );
  const packageDir = join(work, 'package');
  const entries = filesUnder(packageDir);
  if (requireExportTargets)
    assertEmpty(
      `MISSING EXPORT TARGET in ${packed.name}, do not publish`,
      missingExportTargets(packed, entries)
    );
  assertEmpty(
    `TEST SUPPORT in ${packed.name} (a stale dist? rebuild it clean), do not publish`,
    testSupportEntries(packed, entries)
  );
  assertEmpty(
    `SOURCE MAP in ${packed.name}, do not publish`,
    sourceMapEntries(entries, (entry) => readFileSync(join(packageDir, entry), 'utf8'))
  );
  return packed;
}

/**
 * `pnpm pack`s every published package into `outDir` in parallel. Throws, before anything is
 * written, when a version is not a release `x.y.z` (unless `requireRelease` is false) and, per
 * tarball, when a gate fails.
 */
export async function packAll(
  root: string,
  opts: {
    outDir: string;
    requireRelease?: boolean;
    requireExportTargets?: boolean;
    concurrency?: number;
  }
): Promise<PackedTarball[]> {
  const packages = publishedPackages(root);
  if (opts.requireRelease !== false) packages.forEach((p) => assertReleaseVersion(p.manifest));
  const versions = new Map(packages.map((p) => [p.manifest.name, p.manifest.version]));
  mkdirSync(opts.outDir, { recursive: true });

  const lanes = opts.concurrency ?? DEFAULT_PACK_LANES();
  const requireExportTargets = opts.requireExportTargets !== false;
  return pool(packages, lanes, async ({ dir }) => {
    const work = mkdtempSync(join(tmpdir(), 'mermaid-pack-'));
    try {
      await execFileAsync('pnpm', ['pack', '--pack-destination', work], {
        cwd: dir,
        maxBuffer: 16 * 1024 * 1024,
      });
      const packedFile = readdirSync(work).find((f) => f.endsWith('.tgz'));
      if (packedFile === undefined) throw new Error(`pnpm pack wrote no tarball for ${dir}`);
      await execFileAsync('tar', ['-xzf', join(work, packedFile), '-C', work]);

      const manifest = validatePacked(work, versions, requireExportTargets);
      const tarball = join(opts.outDir, packedFile);
      copyFileSync(join(work, packedFile), tarball);
      return { name: manifest.name, version: manifest.version, tarball };
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
}
