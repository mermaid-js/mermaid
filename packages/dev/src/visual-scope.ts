/**
 * Which fixtures the visual jobs photograph (D631, D632, D944, D952). On a PR, the job renders
 * every fixture to SVG in Node on the PR and on its base (`cli/visual-hashes.ts`) and photographs
 * only those whose SVG differs in the PR tiers (`pr-check`, `baseline`), plus any fixture in
 * another tier whose `.mmd` file the PR itself added or edited: with the table measurer the
 * browser draws the same bytes (the node-browser spec in `e2e/browser`), so an unchanged SVG is
 * an unchanged screenshot. On a push to `develop`, it compares against the last completed Argos
 * reference build and skips uploading when no PR-tier fixture was added, modified or removed and
 * no browser-side code changed. Paths decide only what the Node comparison cannot see (the page,
 * the harness) and what needs no comparison at all. Pure: the git, API and file work is in
 * `cli/visual-scope.ts`.
 */

/** `full`: every fixture. `compare`: hash both sides. `skip`: nothing can have changed. */
export interface PathVerdict {
  readonly kind: 'full' | 'compare' | 'skip';
  readonly reason: string;
}

/** Optional content-level checks for shared manifests and workflows (fail-safe `true` if omitted). */
export interface PathInspection {
  readonly isBrowserPackageChange?: (file: string) => boolean;
  readonly isVisualJobChange?: (file: string) => boolean;
}

/**
 * Files under `packages/dev/` that the e2e snapshot page (`www/e2e.html`, `viewer.ts`) never
 * loads: Dev Explorer UI, theme gallery, smoke bundle, and local/retro CLIs (D944).
 */
const DEV_NON_SNAPSHOT: readonly RegExp[] = [
  /^packages\/dev\/src\/browser\/explorer\//,
  /^packages\/dev\/src\/browser\/compare-pane\.ts$/,
  /^packages\/dev\/www\/dev\//,
  /^packages\/dev\/www\/smoke\.html$/,
  /^packages\/dev\/src\/smoke\//,
  /^packages\/dev\/src\/gallery\.ts$/,
  /^packages\/dev\/src\/cli\/(dev|dev-server|gallery|visual-replay)\.ts$/,
];

const PACKAGE_MANIFEST_FILES: readonly RegExp[] = [
  /^package\.json$/,
  /^packages\/dev\/package\.json$/,
];

const CI_WORKFLOW = '.github/workflows/ci.yml';

/**
 * Code the Node comparison cannot see, because it only runs in the browser or decides how a
 * screenshot is taken: the e2e page server and browser adapter, the snapshot spec and its helpers,
 * the Playwright setup, the DOM adapter, and the upload scripts.
 */
const BROWSER_SIDE: readonly RegExp[] = [
  /^packages\/dev\/(?!.*\.spec\.ts$)/,
  /^e2e\/helpers\/(?!.*\.spec\.ts$)/,
  /^e2e\/rendering\/mmd-snapshots\.spec\.ts$/,
  /^playwright\.config\.ts$/,
  /^packages\/mermaid-base\/src\/dom(?!.*\.spec\.ts$)/,
  /^\.github\/scripts\//,
];

/** Files no screenshot depends on: prose, tests, dev-explorer-only UI and non-rendering packages. */
const NEVER_RENDERED: readonly RegExp[] = [
  /\.md$/,
  /^(docs|v13\/docs|\.changeset|dev-diagrams|tools)\//,
  /\.spec\.ts$/,
  /^packages\/(bench|conformance|language-[^/]+)\//,
  ...DEV_NON_SNAPSHOT,
];

const matches = (patterns: readonly RegExp[], file: string): boolean =>
  patterns.some((pattern) => pattern.test(file));

function isBrowserSideFile(file: string, inspect?: PathInspection): boolean {
  if (matches(PACKAGE_MANIFEST_FILES, file)) {
    return inspect?.isBrowserPackageChange ? inspect.isBrowserPackageChange(file) : true;
  }
  if (file === CI_WORKFLOW) {
    return inspect?.isVisualJobChange ? inspect.isVisualJobChange(file) : true;
  }
  if (matches(DEV_NON_SNAPSHOT, file)) return false;
  return matches(BROWSER_SIDE, file);
}

/** What the changed files alone say. An empty list is `compare`: nothing is known. */
export function classifyPaths(files: readonly string[], inspect?: PathInspection): PathVerdict {
  const browserSide = files.filter((file) => isBrowserSideFile(file, inspect));
  if (browserSide.length > 0) {
    return { kind: 'full', reason: `browser-side or harness code changed: ${browserSide[0]}` };
  }
  if (files.length > 0 && files.every((file) => matches(NEVER_RENDERED, file))) {
    return { kind: 'skip', reason: 'only docs, tests or packages the render does not use' };
  }
  return { kind: 'compare', reason: 'rendering code may have changed' };
}

export type Hashes = Readonly<Record<string, string>>;

/** Fixtures of `head` whose hash is new or differs from `base`, sorted. Removed ones are left out. */
export function changedFixtures(base: Hashes, head: Hashes): string[] {
  return Object.keys(head)
    .filter((fixture) => base[fixture] !== head[fixture])
    .sort();
}

/** Fixtures present in `base` that are no longer in `head`, sorted. */
export function removedFixtures(base: Hashes, head: Hashes): string[] {
  return Object.keys(base)
    .filter((fixture) => !(fixture in head))
    .sort();
}

export interface Decision {
  /** `full`: every fixture of the tiers. `subset`: only `photograph`. `skip`: none. */
  readonly mode: 'full' | 'subset' | 'skip';
  readonly reason: string;
  /** Changed fixtures in the tiers this run photographs (mode `subset`). */
  readonly photograph: readonly string[];
  /** Changed fixtures in the other tiers: the nightly run photographs them. */
  readonly nightly: readonly string[];
}

const tierOf = (fixture: string): string => fixture.split('/')[1] ?? '';

const full = (reason: string): Decision => ({ mode: 'full', reason, photograph: [], nightly: [] });

const skip = (reason: string, nightly: readonly string[] = []): Decision => ({
  mode: 'skip',
  reason,
  photograph: [],
  nightly,
});

const FIXTURE_PREFIX = 'e2e/diagrams/';

/** Fixture paths (relative to `e2e/diagrams/`) directly added or modified in `files`. */
export function directFixturesOf(files: readonly string[]): Set<string> {
  const fixtures = new Set<string>();
  for (const file of files) {
    if (file.startsWith(FIXTURE_PREFIX) && /\.mmd$/i.test(file)) {
      fixtures.add(file.slice(FIXTURE_PREFIX.length));
    }
  }
  return fixtures;
}

/**
 * The decision for a compared PR: `changed` split into what this run photographs (fixtures in
 * `tiers`, plus any fixture in `directFixtures` whose `.mmd` file the PR itself added or edited;
 * D952) and the rest (untouched nightly-tier fixtures left to the nightly monitoring run).
 */
export function decideFromHashes(
  changed: readonly string[],
  tiers: readonly string[],
  directFixtures?: ReadonlySet<string>
): Decision {
  const inScope = (fixture: string): boolean =>
    tiers.includes(tierOf(fixture)) || (directFixtures?.has(fixture) ?? false);
  const photograph = changed.filter(inScope);
  const nightly = changed.filter((fixture) => !inScope(fixture));
  if (photograph.length === 0) {
    return skip('no fixture of these tiers renders differently', nightly);
  }
  return {
    mode: 'subset',
    reason: `${photograph.length} ${photograph.length === 1 ? 'fixture renders' : 'fixtures render'} differently`,
    photograph,
    nightly,
  };
}

/** The decision that needs no comparison, or undefined when the hashes must decide. */
export function decideWithoutHashes(input: {
  readonly event: string;
  readonly forceFull: boolean;
  readonly files: readonly string[];
  readonly inspect?: PathInspection;
}): Decision | undefined {
  if (input.event !== 'pull_request') {
    return full(`a ${input.event} run photographs everything (the baseline)`);
  }
  if (input.forceFull) return full('the PR has the `ci: visual full` label');
  const verdict = classifyPaths(input.files, input.inspect);
  if (verdict.kind === 'full') return full(verdict.reason);
  if (verdict.kind === 'skip') return skip(verdict.reason);
  return undefined;
}

const shortSha = (sha: string): string => sha.slice(0, 10);

/**
 * Early path-based decision for a `push` baseline run compared with the last completed Argos
 * reference commit `baselineSha` (D944). Returns `undefined` when Node SVG hashes must decide.
 */
export function decidePushWithoutHashes(input: {
  readonly baselineSha?: string;
  readonly files: readonly string[];
  readonly inspect?: PathInspection;
}): Decision | undefined {
  if (!input.baselineSha) {
    return full('no recent Argos reference build found on develop (refreshing baseline)');
  }
  if (input.files.length === 0) {
    return skip(`no files changed since Argos baseline ${shortSha(input.baselineSha)}`);
  }
  const verdict = classifyPaths(input.files, input.inspect);
  if (verdict.kind === 'full') return full(verdict.reason);
  if (verdict.kind === 'skip') {
    return skip(`${verdict.reason} since Argos baseline ${shortSha(input.baselineSha)}`);
  }
  return undefined;
}

/**
 * Hash-based decision for a `push` baseline run against `baselineSha` (D944). Argos subset builds
 * cannot be baselines, so any added, modified or removed PR-tier fixture refreshes the full
 * baseline; when none changed, skipping preserves the previous approved baseline.
 */
export function decidePushFromHashes(
  base: Hashes,
  head: Hashes,
  tiers: readonly string[],
  baselineSha: string
): Decision {
  const changed = changedFixtures(base, head);
  const removed = removedFixtures(base, head);
  const changedInTiers = changed.filter((fixture) => tiers.includes(tierOf(fixture)));
  const removedInTiers = removed.filter((fixture) => tiers.includes(tierOf(fixture)));
  const nightly = changed.filter((fixture) => !tiers.includes(tierOf(fixture)));
  if (changedInTiers.length === 0 && removedInTiers.length === 0) {
    return skip(
      `no fixture of these tiers changed since Argos baseline ${shortSha(baselineSha)}`,
      nightly
    );
  }
  const parts: string[] = [];
  if (changedInTiers.length > 0) parts.push(`${changedInTiers.length} changed/added`);
  if (removedInTiers.length > 0) parts.push(`${removedInTiers.length} removed`);
  return full(
    `${parts.join(', ')} in these tiers since Argos baseline ${shortSha(baselineSha)} (refreshing baseline)`
  );
}

/**
 * Decision for the scheduled nightly baseline (D944). Never subsets and never relies on Node SVG
 * hashing so the nightly remains an independent safety net (D632). Skips only on `schedule` when
 * `HEAD` already has a nightly build or only non-rendering files changed since `lastNightlySha`.
 */
export function decideNightly(input: {
  readonly event: string;
  readonly headSha: string;
  readonly lastNightlySha?: string;
  readonly files?: readonly string[];
}): Decision {
  if (input.event !== 'schedule') {
    return full(`a ${input.event} run photographs every tier`);
  }
  if (!input.lastNightlySha) {
    return full('no recent nightly Argos build found to compare against');
  }
  if (input.lastNightlySha === input.headSha) {
    return skip(`HEAD (${shortSha(input.headSha)}) already has a nightly Argos build`);
  }
  const files = input.files ?? [];
  if (files.length === 0) {
    return skip(`no files changed since nightly build ${shortSha(input.lastNightlySha)}`);
  }
  if (files.every((file) => matches(NEVER_RENDERED, file))) {
    return skip(
      `only docs, tests or non-rendering files changed since nightly build ${shortSha(input.lastNightlySha)}`
    );
  }
  return full(
    `rendering or harness files changed since nightly build ${shortSha(input.lastNightlySha)}`
  );
}

/** The fail-safe: when the comparison itself breaks, photograph everything. */
export const fullAfterFailure = (error: unknown): Decision =>
  full(`the comparison failed (${error instanceof Error ? error.message : String(error)})`);

const byFolder = (fixtures: readonly string[]): string => {
  const counts = new Map<string, number>();
  for (const fixture of fixtures) {
    const folder = fixture.split('/')[0] ?? '';
    counts.set(folder, (counts.get(folder) ?? 0) + 1);
  }
  return [...counts]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([folder, count]) => `${folder} ${count}`)
    .join(', ');
};

/** How many fixture paths the summary lists before it says "and N more". */
const LISTED = 40;

const listing = (fixtures: readonly string[]): string[] => [
  ...fixtures.slice(0, LISTED).map((fixture) => `- \`${fixture}\``),
  ...(fixtures.length > LISTED ? [`- and ${fixtures.length - LISTED} more`] : []),
];

/** The job summary (Markdown): the mode, why, and what changed where. */
export function summarize(decision: Decision): string {
  const lines = [`### Visual scope: ${decision.mode}`, '', decision.reason];
  if (decision.photograph.length > 0) {
    lines.push('', `**Photographed (${byFolder(decision.photograph)}):**`, '');
    lines.push(...listing(decision.photograph));
  }
  if (decision.nightly.length > 0) {
    lines.push(
      '',
      `**Also changed, in tiers only the nightly photographs (${byFolder(decision.nightly)}):**`,
      ''
    );
    lines.push(...listing(decision.nightly));
  }
  return `${lines.join('\n')}\n`;
}

export interface Replay {
  readonly total: number;
  readonly full: number;
  readonly compare: number;
  readonly skip: number;
  /** The first file that forced a full run, by how many PRs it did so in; most frequent first. */
  readonly fullBecause: readonly (readonly [file: string, prs: number])[];
}

/** What the path rules alone decide for each of `prs` (their changed files): the retro's numbers. */
export function replayPaths(prs: readonly (readonly string[])[]): Replay {
  const counts = { full: 0, compare: 0, skip: 0 };
  const because = new Map<string, number>();
  for (const files of prs) {
    const verdict = classifyPaths(files);
    counts[verdict.kind] += 1;
    if (verdict.kind === 'full') {
      const file = verdict.reason.slice(verdict.reason.indexOf(': ') + 2);
      because.set(file, (because.get(file) ?? 0) + 1);
    }
  }
  const fullBecause = [...because].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  return { total: prs.length, ...counts, fullBecause };
}
