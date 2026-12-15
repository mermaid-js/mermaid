/**
 * What a manual beta release would do, read-only (v13/docs/RELEASING.md): the packages the
 * pending changesets bump (from `changeset status --output`), and the versions already bumped
 * but not yet on the registry (a release that stopped half way).
 */
import { relative } from 'node:path';

/**
 * The `--output` argument for `changeset status`, run with `cwd: root`, that writes to `file`.
 * changesets writes to `path.join(cwd, output)` even when `output` is absolute, so an absolute
 * path is turned into one relative to the root.
 */
export function statusOutputArg(root: string, file: string): string {
  return relative(root, file);
}

/** The part of `changeset status --output` the plan reads. */
export interface ChangesetStatus {
  releases: {
    name: string;
    type: string;
    oldVersion: string;
    newVersion: string;
    changesets: string[];
  }[];
}

export interface PlannedRelease {
  name: string;
  from: string;
  to: string;
  /** Changeset ids naming this package; empty when it is bumped only as a dependent. */
  changesets: string[];
}

/** The published packages `changeset version` would bump; private and no-op entries dropped. */
export function releasePlan(
  status: ChangesetStatus,
  published: readonly string[]
): PlannedRelease[] {
  const names = new Set(published);
  return status.releases
    .filter((r) => names.has(r.name) && r.oldVersion !== r.newVersion)
    .map((r) => ({ name: r.name, from: r.oldVersion, to: r.newVersion, changesets: r.changesets }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export type NextStep = 'version' | 'publish' | 'version-then-publish' | 'nothing';

/**
 * A publish ships HEAD. With changesets pending, HEAD already holds their code, so version first
 * and then publish every version not on the registry yet, a half-finished release's included.
 * A beta number that never reaches the registry is harmless; a changelog that misses code is not.
 */
export function nextStep(pending: number, unpublished: number): NextStep {
  if (unpublished > 0) return pending > 0 ? 'version-then-publish' : 'publish';
  return pending > 0 ? 'version' : 'nothing';
}

/** The dependency fields through which a bump makes `changeset version` re-release a package. */
interface DependentManifest {
  name: string;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  /** Not followed: a devDependency is updated but never re-releases the package. */
  devDependencies?: Record<string, string>;
}

/**
 * `name` and every package that uses it, directly or transitively, through `dependencies`,
 * `optionalDependencies` or `peerDependencies`: what a changeset on `name` alone releases, since
 * the exact pins (RELEASING.md §2) re-release each dependent. Sorted by name.
 */
export function withDependents(manifests: readonly DependentManifest[], name: string): string[] {
  const out = new Set([name]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const m of manifests) {
      if (out.has(m.name)) continue;
      const uses = [m.dependencies, m.optionalDependencies, m.peerDependencies].some((f) =>
        Object.keys(f ?? {}).some((dep) => out.has(dep))
      );
      if (uses) {
        out.add(m.name);
        grew = true;
      }
    }
  }
  return [...out].sort((a, b) => a.localeCompare(b));
}
