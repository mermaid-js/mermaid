/**
 * The package.json that goes into a published tarball (R-REL-2).
 *
 * `pnpm pack` already turns `workspace:` ranges into concrete ones. On top of that, in the
 * `beforePacking` hook of `.pnpmfile.cjs` (so for `pnpm pack` and `pnpm publish` alike):
 * - the `mermaid-source` export condition is dropped: it points at `src/`, which is not shipped
 *   (`danglingExports` refuses a subpath that had no other target);
 * - in a diagram package or shared, a workspace-only test subpath is dropped whole: `./testing`
 *   or `./testing/…` with no target but `mermaid-source`. The specs and conformance import it
 *   from the workspace; its files are left out of the build, so it is not in the tarball (#816).
 *   `testSupportEntries` refuses a tarball that holds test support all the same (a stale `dist`);
 * - devDependencies are dropped: they name private workspace packages and mean nothing to users.
 * `workspaceLeaks` is the publish-fork "parser-leak gate": a `workspace:` range left in a
 * manifest makes the package uninstallable outside the monorepo.
 */

export interface PackedManifest {
  name: string;
  version: string;
  main?: unknown;
  types?: unknown;
  bin?: unknown;
  exports?: unknown;
  repository?: unknown;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  [key: string]: unknown;
}

/**
 * The dist-tag a release gets: `latest`, the tag v12's releases
 * got from `changeset publish`. Only release versions go out (`assertReleaseVersion`), so a
 * prerelease never moves it. `v13-beta` stays at the last beta of each package (D887).
 */
export const DIST_TAG = 'latest';

const SOURCE_CONDITION = 'mermaid-source';
const DEP_FIELDS = ['dependencies', 'optionalDependencies', 'peerDependencies'] as const;

/** `./testing`, `./testing/layout-invariants`: the subpath names test support may use. */
const TEST_SUBPATH = /^\.\/testing(?:\/|$)/;

/**
 * The packages whose test subpaths are workspace-only: the diagram, plugin and layout packages,
 * and shared. Elsewhere a `./testing` is published on purpose (language-service builds it), so a
 * source-only one there is still a dangling export.
 */
const WORKSPACE_TESTING = /^@mermaid-js\/(?:diagram-[^/]+|plugin-[^/]+|layout-[^/]+|shared)$/;

/** A test subpath whose only target is the source: the workspace resolves it, users never see it. */
function workspaceOnly([key, value]: [string, unknown]): boolean {
  if (!TEST_SUBPATH.test(key) || value === null || typeof value !== 'object') return false;
  const conditions = Object.keys(value);
  return conditions.length === 1 && conditions[0] === SOURCE_CONDITION;
}

function dropWorkspaceOnly(exports: unknown): unknown {
  if (exports === null || typeof exports !== 'object' || Array.isArray(exports)) return exports;
  return Object.fromEntries(Object.entries(exports).filter((entry) => !workspaceOnly(entry)));
}

/**
 * A compiled file only tests use: ported v12 spec adapters, `__tests__/` and `fixtures/`
 * folders, `*.fixtures`, `*.spec` and `*.test` modules, harnesses, test contexts, layout
 * invariants and `testing` entries.
 */
const TEST_SUPPORT_ENTRY = new RegExp(
  [
    String.raw`(?:^|/)(?:v12-specs|__tests__|fixtures|testing)/`,
    String.raw`(?:^|/)(?:harness|invariants|test-context|testing|fixtures)\.(?:d\.ts|[cm]?js)(?:\.map)?$`,
    String.raw`\.(?:fixtures|spec|test)\.(?:d\.ts|[cm]?js)(?:\.map)?$`,
  ].join('|')
);

/** Every path an export value names, under any condition. */
function targets(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (value === null || typeof value !== 'object') return [];
  return Object.values(value).flatMap(targets);
}

/** Matches a wildcard export pattern (`*` matches any substring) against a tarball entry. */
function matchesWildcardTarget(pattern: string, entry: string): boolean {
  const parts = pattern.split('*');
  const first = parts[0]!;
  const last = parts.at(-1)!;
  if (!entry.startsWith(first) || !entry.endsWith(last)) return false;
  let pos = first.length;
  const end = entry.length - last.length;
  if (pos > end) return false;
  for (const part of parts.slice(1, -1)) {
    const next = entry.indexOf(part, pos);
    if (next === -1 || next + part.length > end) return false;
    pos = next + part.length;
  }
  return true;
}

function declaredTargets(manifest: PackedManifest): string[] {
  const raw = [
    ...targets(manifest.exports),
    ...targets(manifest.main),
    ...targets(manifest.types),
    ...targets(manifest.bin),
  ];
  return [...new Set(raw.map((target) => target.replace(/^\.\//, '')))];
}

/**
 * Public targets declared in `exports`, `main`, `types` or `bin` that are absent from the packed
 * tarball. Wildcard patterns (`*`) fail when no tarball entry matches them.
 */
export function missingExportTargets(
  manifest: PackedManifest,
  entries: readonly string[]
): string[] {
  const entrySet = new Set(entries);
  return declaredTargets(manifest).filter((target) =>
    target.includes('*')
      ? !entries.some((entry) => matchesWildcardTarget(target, entry))
      : !entrySet.has(target)
  );
}

/** The folders of the test subpaths a manifest publishes on purpose (core's `./svg/testing`). */
function publishedTestDirs(manifest: PackedManifest): string[] {
  const exports = manifest.exports;
  if (exports === null || typeof exports !== 'object' || Array.isArray(exports)) return [];
  return Object.entries(exports)
    .filter(([key]) => /(?:^|\/)testing(?:\/|$)/.test(key))
    .flatMap(([, value]) => targets(value))
    .map((target) => target.replace(/^\.\//, '').replace(/[^/]*$/, ''));
}

/**
 * The entries of a tarball (paths relative to its `package/`) that are test support no published
 * subpath names: a stale `dist` from an older build, or a build that compiled a test file (#816).
 */
export function testSupportEntries(manifest: PackedManifest, entries: readonly string[]): string[] {
  const allowed = publishedTestDirs(manifest);
  return entries.filter(
    (entry) => TEST_SUPPORT_ENTRY.test(entry) && !allowed.some((dir) => entry.startsWith(dir))
  );
}

/** Compiled module and declaration extensions that can carry a `sourceMappingURL` comment. */
const SOURCE_MAP_COMMENT_EXT = /\.(?:[cm]?js|d\.[cm]?ts)$/;

/**
 * Tarball entries (paths relative to `package/`) that ship source maps: any `.map` file, or any
 * `.js`/`.mjs`/`.cjs`/`.d.ts` file whose contents contain `sourceMappingURL`
 * (mermaid-js/mermaid-v13#1718).
 */
export function sourceMapEntries(
  entries: readonly string[],
  readFile: (entry: string) => string
): string[] {
  const problems: string[] = [];
  for (const entry of entries) {
    if (entry.endsWith('.map')) {
      problems.push(entry);
    } else if (SOURCE_MAP_COMMENT_EXT.test(entry) && readFile(entry).includes('sourceMappingURL')) {
      problems.push(`${entry} (sourceMappingURL)`);
    }
  }
  return problems;
}

function stripSourceCondition(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripSourceCondition);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([k]) => k !== SOURCE_CONDITION)
      .map(([k, v]) => [k, stripSourceCondition(v)])
  );
}

export function publishManifest(packed: PackedManifest): PackedManifest {
  const out: PackedManifest = { ...packed };
  delete out.devDependencies;
  if (out.exports !== undefined) {
    const exports = WORKSPACE_TESTING.test(packed.name)
      ? dropWorkspaceOnly(out.exports)
      : out.exports;
    out.exports = stripSourceCondition(exports);
  }
  return out;
}

export function workspaceLeaks(manifest: PackedManifest): string[] {
  const leaks: string[] = [];
  for (const field of [...DEP_FIELDS, 'devDependencies'] as const)
    for (const [dep, range] of Object.entries(manifest[field] ?? {}))
      if (range.includes('workspace:')) leaks.push(`${field}: ${dep}@${range}`);
  return leaks;
}

/**
 * Export subpaths that are unusable once published: left with no target after the
 * `mermaid-source` condition is dropped (`"./monarch.json": {}`, #174), or still pointing into
 * `src/`, which is not shipped.
 */
export function danglingExports(manifest: PackedManifest): string[] {
  const exports = manifest.exports;
  if (exports === null || typeof exports !== 'object' || Array.isArray(exports)) return [];
  return Object.entries(exports)
    .filter(([key]) => key.startsWith('.'))
    .filter(([, value]) => {
      const all = targets(value);
      return all.length === 0 || all.some((t) => t.startsWith('./src/'));
    })
    .map(([key]) => key);
}

/**
 * Dependencies on the set's own packages must name its exact version: the set is built and
 * tested together, and with `^13.0.0` a user who pins `mermaid` exactly would still float
 * `@mermaid-js/core`. Use `workspace:*`, which `pnpm pack` writes as exact.
 */
export function inexactWorkspaceRanges(
  manifest: PackedManifest,
  versions: ReadonlyMap<string, string>
): string[] {
  const problems: string[] = [];
  for (const field of DEP_FIELDS)
    for (const [dep, range] of Object.entries(manifest[field] ?? {})) {
      const version = versions.get(dep);
      if (version !== undefined && range !== version)
        problems.push(`${field}: ${dep}@${range} (want exactly ${version})`);
    }
  return problems;
}

/** Only `x.y.z` goes out, so a leftover beta or alpha version is never tagged `latest`. */
export function assertReleaseVersion(manifest: Pick<PackedManifest, 'name' | 'version'>): void {
  if (!/^\d+\.\d+\.\d+$/.test(manifest.version))
    throw new Error(
      `${manifest.name}@${manifest.version} is not a release version (x.y.z); refusing to publish it as ${DIST_TAG}`
    );
}
