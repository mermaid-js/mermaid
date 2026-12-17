/**
 * Pure planning, parsing and formatting logic for the PR fallow gate (`fallow-pr-cli.ts`, D896).
 * Keeps every function small and unit-testable so the PR gate itself stays below CRAP thresholds.
 */

export const PR_COMMENT_MARKER = '<!-- fallow-pr-audit -->';
const MAX_COMMENT_CHARS = 55_000;
const CRAP_THRESHOLD = 30;

export interface HealthFinding {
  readonly path: string;
  readonly name: string;
  readonly line: number;
  readonly cyclomatic: number;
  readonly cognitive: number;
  readonly line_count: number;
  readonly crap?: number;
  readonly coverage_pct?: number;
  readonly coverage_tier?: string;
  readonly coverage_source?: string;
  readonly exceeded?: string;
  readonly severity?: string;
}

export interface CloneInstance {
  readonly file: string;
  readonly start_line: number;
  readonly end_line: number;
}

export interface CloneGroup {
  readonly instances: readonly CloneInstance[];
  readonly line_count: number;
  readonly token_count: number;
}

export interface DupesReport {
  readonly passed: boolean;
  readonly cloneGroups: readonly CloneGroup[];
  readonly staleEntries: number;
  readonly parseError?: string;
}

export interface BaselineStalenessReport {
  readonly passed: boolean;
  readonly staleDeadCodeEntries: number;
  readonly deadCodeIssues?: number;
  readonly missingHealthFiles: readonly string[];
  readonly parseError?: string;
}

export interface CoveragePlan {
  readonly targets: readonly string[];
  readonly projects: readonly string[];
  readonly canWiden: boolean;
}

export interface FallowPrReport {
  readonly passed: boolean;
  readonly base: string;
  readonly auditPassed: boolean;
  readonly auditSummary: string;
  readonly dupes: DupesReport;
  readonly baseline?: BaselineStalenessReport;
  readonly crapFindings: readonly HealthFinding[];
  readonly crapSkipped: boolean;
  readonly crapUnchecked?: readonly string[];
  readonly crapNote?: string;
  readonly crapError?: string;
  readonly elapsedSeconds: number;
}

export interface CliArgs {
  readonly base: string;
  readonly summaryFile?: string;
  readonly skipCrap: boolean;
}

const CODE_EXT = /\.[cm]?[jt]sx?$/;
// Mirrors `.fallowrc.json` (`ignorePatterns`, `ignoreFindings`, `health.ignore`) so PR CRAP
// does not skip files such as `__tests__/` helpers, `packages/examples/`, or non-`tools/`
// `fixtures/` that `fallow-nightly.yml` scores.
const IGNORED_CRAP_PATH =
  /(?:^|\/)(?:generated|v12-specs|testing)\/|^tools\/(?:.*\/)?fixtures\/|\.(?:spec|test)\.[cm]?[jt]sx?$|^(?:packages\/docs|v13\/docs|packages\/dev\/www)\/|^e2e\/(?:global-teardown\.ts|helpers\/coverage\.ts|platform\/.*\.m?js)$/;

/** True when `file` is a non-test source file that fallow's health check scores for CRAP. */
export function isCrapCandidatePath(file: string): boolean {
  return CODE_EXT.test(file) && !IGNORED_CRAP_PATH.test(file);
}

/** Parses CLI flags for `fallow-pr-cli.ts`. */
export function parseCliArgs(argv: readonly string[]): CliArgs {
  let base = 'HEAD^1';
  let summaryFile: string | undefined;
  let skipCrap = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--base' && argv[i + 1]) base = argv[++i]!;
    else if (arg === '--summary-file' && argv[i + 1]) summaryFile = argv[++i]!;
    else if (arg === '--skip-crap') skipCrap = true;
  }
  return summaryFile === undefined ? { base, skipCrap } : { base, summaryFile, skipCrap };
}

function matchConformanceDir(
  diagramName: string,
  conformanceDirs: readonly string[]
): string | undefined {
  const needle = diagramName.toLowerCase();
  return conformanceDirs.find((dir) => dir.toLowerCase() === needle);
}

export interface SingleTarget {
  readonly targets: readonly string[];
  readonly projects: readonly string[];
  readonly canWiden: boolean;
}

function targetForDiagram(pkg: string, conformanceDirs: readonly string[]): SingleTarget {
  const id = pkg.slice('diagram-'.length);
  const targets = [`packages/${pkg}`];
  const conf = matchConformanceDir(id, conformanceDirs);
  if (conf) targets.push(`packages/conformance/src/${conf}`);
  const projects = id === 'gantt' ? ['gantt-utc', 'gantt-la'] : ['workspace'];
  return { targets, projects, canWiden: false };
}

// Excludes fuzzing, DDLT, timing/stress, language-budget, and heavy TALA benchmark specs that
// blow the V8 coverage budget without adding unit branch coverage (matches `fallow-nightly.yml`
// excluding the `timing` and `language-budget` projects).
const SLOW_COVERAGE_SPEC =
  /(?:^|\/)(?:property|[^/]+\.ddlt|[^/]*stress[^/]*|[^/]+-linear|layout-tala|optimizer-quiet|language-budget[^/]*)\.spec\.ts$/;

/** True when `file` is a unit spec fast enough for the PR CRAP coverage budget. */
export function isFastCoverageSpec(file: string): boolean {
  return file.endsWith('.spec.ts') && !SLOW_COVERAGE_SPEC.test(file);
}

function targetForCore(parts: readonly string[], mode: 'narrow' | 'wide'): SingleTarget {
  if (mode === 'wide' || parts[2] !== 'src' || parts.length < 5) {
    return { targets: ['packages/core'], projects: ['workspace'], canWiden: false };
  }
  const sub =
    parts[3] === 'layout' && parts.length >= 6
      ? `packages/core/src/layout/${parts[4]}`
      : `packages/core/src/${parts[3]}`;
  return { targets: [sub], projects: ['workspace'], canWiden: true };
}

function targetForConformance(parts: readonly string[]): SingleTarget {
  const sub = parts[2] === 'src' && parts.length >= 5 ? parts[3] : undefined;
  const targets = sub && sub !== 'tala' ? [`packages/conformance/src/${sub}`] : [];
  const projects = sub === 'gantt' ? ['gantt-utc', 'gantt-la'] : ['workspace'];
  return { targets, projects, canWiden: false };
}

function targetForPackage(
  parts: readonly string[],
  conformanceDirs: readonly string[],
  mode: 'narrow' | 'wide'
): SingleTarget {
  const pkg = parts[1]!;
  if (pkg.startsWith('diagram-')) return targetForDiagram(pkg, conformanceDirs);
  if (pkg === 'core') return targetForCore(parts, mode);
  if (pkg === 'conformance') return targetForConformance(parts);
  if (pkg === 'mermaid-base') {
    return {
      targets: ['packages/mermaid', 'packages/mermaid-base'],
      projects: ['workspace'],
      canWiden: false,
    };
  }
  const projects = pkg === 'plugin-interactions' ? ['workspace', 'gantt-utc'] : ['workspace'];
  return { targets: [`packages/${pkg}`], projects, canWiden: false };
}

export function targetForFile(
  file: string,
  conformanceDirs: readonly string[],
  mode: 'narrow' | 'wide'
): SingleTarget {
  const parts = file.split('/');
  if (parts[0] === 'packages' && parts.length >= 3) {
    return targetForPackage(parts, conformanceDirs, mode);
  }
  if (parts[0] === 'tools' && parts.length >= 3) {
    return { targets: [`tools/${parts[1]}`], projects: ['workspace'], canWiden: false };
  }
  if (parts[0] === 'e2e' && (parts[1] === 'platform' || parts[1] === 'helpers')) {
    return { targets: ['e2e/helpers'], projects: ['workspace'], canWiden: false };
  }
  return { targets: [], projects: [], canWiden: false };
}

function pruneNestedTargets(sorted: readonly string[]): string[] {
  const kept: string[] = [];
  for (const target of sorted) {
    if (!kept.some((prev) => target.startsWith(`${prev}/`))) kept.push(target);
  }
  return kept;
}

/**
 * Maps changed source files to bounded Vitest path targets and project names so exact CRAP
 * coverage finishes in seconds without pulling in the whole conformance suite (D896).
 */
export function coveragePlan(
  files: readonly string[],
  conformanceDirs: readonly string[],
  mode: 'narrow' | 'wide' = 'narrow'
): CoveragePlan {
  const targets = new Set<string>();
  const projects = new Set<string>();
  let canWiden = false;
  for (const file of files) {
    const entry = targetForFile(file, conformanceDirs, mode);
    for (const target of entry.targets) targets.add(target);
    for (const project of entry.projects) projects.add(project);
    if (entry.canWiden) canWiden = true;
  }
  return {
    targets: pruneNestedTargets([...targets].sort()),
    projects: [...projects].sort(),
    canWiden,
  };
}

export interface HealthParseResult {
  readonly findings: readonly HealthFinding[];
  readonly error?: string;
}

/** Parses `fallow health --format json` output alongside its exit code (0 = clean, 1 = findings). */
export function parseHealthFindings(jsonText: string, exitCode = 0): HealthParseResult {
  if (exitCode < 0 || exitCode > 1) {
    return { findings: [], error: `\`fallow health\` exited with code ${exitCode}.` };
  }
  try {
    const parsed = JSON.parse(jsonText) as { findings?: unknown };
    if (!Array.isArray(parsed.findings)) {
      return { findings: [], error: '`fallow health` output did not contain a `findings` array.' };
    }
    return { findings: parsed.findings as HealthFinding[] };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return { findings: [], error: `Failed to parse \`fallow health\` output: ${msg}` };
  }
}

/** Keeps changed candidate files that contain at least one function with cyclomatic at least 5. */
export function complexCandidatePaths(
  findings: readonly HealthFinding[],
  changed: ReadonlySet<string>
): string[] {
  const paths = new Set<string>();
  for (const f of findings) {
    if (changed.has(f.path) && f.cyclomatic >= 5) paths.add(f.path);
  }
  return [...paths].sort();
}

function isBlockingHealthFinding(finding: HealthFinding): boolean {
  if ((finding.crap ?? 0) >= CRAP_THRESHOLD) return true;
  return finding.exceeded !== undefined && finding.exceeded !== 'crap';
}

/**
 * Keeps all unignored health findings in the changed candidate files: both Istanbul-measured
 * and estimated CRAP at least 30 (e.g. ES `#private` methods emitted as `(anonymous_N)` by V8),
 * plus any cyclomatic/cognitive complexity findings that `fallow audit` lets through as `worsened`
 * or renamed `inherited`.
 */
export function filterCrapFindings(
  findings: readonly HealthFinding[],
  changed: ReadonlySet<string>
): HealthFinding[] {
  return findings.filter((f) => changed.has(f.path) && isBlockingHealthFinding(f));
}

/**
 * Keeps ES `#private` methods with static CRAP at least 30 in the changed files. V8 emits
 * `#private` methods as `(anonymous_N)` in `coverage-final.json`, so nightly always scores them
 * with fallow's static estimate; checking them without Vitest catches regressions even on timeout.
 */
export function filterStaticPrivateCrapFindings(
  findings: readonly HealthFinding[],
  changed: ReadonlySet<string>
): HealthFinding[] {
  return findings.filter(
    (f) => changed.has(f.path) && f.name.startsWith('#') && (f.crap ?? 0) >= CRAP_THRESHOLD
  );
}

// Conformance parity adapters are dynamically imported via `suite.ts` by `parity.spec.ts`, so
// fallow's static import graph cannot see their test coverage even though Vitest runs them.
const DYNAMIC_CONFORMANCE_ADAPTER = /^packages\/conformance\/src\/[^/]+\/v13\.ts$/;

/**
 * Finds non-test source files whose static fallow health reports `coverage_tier: "none"` and
 * CRAP at least 30 (e.g., an unchanged file whose only referencing spec was deleted in a PR).
 */
export function orphanStaticCrapPaths(findings: readonly HealthFinding[]): string[] {
  const paths = new Set<string>();
  for (const f of findings) {
    if (
      f.coverage_tier === 'none' &&
      (f.crap ?? 0) >= CRAP_THRESHOLD &&
      isCrapCandidatePath(f.path) &&
      !DYNAMIC_CONFORMANCE_ADAPTER.test(f.path)
    ) {
      paths.add(f.path);
    }
  }
  return [...paths].sort();
}

function findingKey(f: HealthFinding): string {
  return `${f.path}:${f.line}:${f.name}`;
}

/**
 * Merges coverage-measured CRAP findings with unconditional whole-tree static complexity findings
 * (`fallow health --max-crap 999999`), preferring the richer CRAP entry when both report the same
 * function. Ensures cyclomatic/cognitive/file-lines violations never slip past a Vitest timeout.
 */
export function mergeHealthFindings(
  staticComplexity: readonly HealthFinding[],
  crapFindings: readonly HealthFinding[]
): HealthFinding[] {
  const seen = new Set(crapFindings.map(findingKey));
  const merged = [...crapFindings];
  for (const finding of staticComplexity) {
    const key = findingKey(finding);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(finding);
    }
  }
  return merged;
}

/** Parses `fallow dead-code --fail-on-stale-baseline --format json` output for staleness and issues. */
export function parseDeadCodeStaleness(
  jsonText: string,
  exitCode: number
): {
  readonly staleEntries: number;
  readonly deadCodeIssues: number;
  readonly parseError?: string;
} {
  try {
    const parsed = JSON.parse(jsonText) as {
      total_issues?: number;
      baseline_staleness?: { stale_entries?: number };
    };
    const staleEntries = parsed.baseline_staleness?.stale_entries ?? 0;
    const deadCodeIssues = parsed.total_issues ?? 0;
    if (exitCode !== 0 && staleEntries === 0 && deadCodeIssues === 0) {
      return {
        staleEntries: 0,
        deadCodeIssues: 0,
        parseError: `\`fallow dead-code --fail-on-stale-baseline\` exited with code ${exitCode}.`,
      };
    }
    return { staleEntries, deadCodeIssues };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return {
      staleEntries: 0,
      deadCodeIssues: 0,
      parseError: `Failed to parse \`fallow dead-code\` output: ${msg}`,
    };
  }
}

function runtimeFindingPath(entry: string): string {
  const idx = entry.indexOf(':');
  return idx === -1 ? entry : entry.slice(0, idx);
}

/** Lists paths referenced by `.fallow-baseline/health.json` that no longer exist on disk. */
export function findMissingHealthBaselinePaths(
  jsonText: string,
  fileExists: (path: string) => boolean
): { readonly missingFiles: string[]; readonly parseError?: string } {
  try {
    const parsed = JSON.parse(jsonText) as {
      finding_counts?: Record<string, unknown>;
      runtime_coverage_findings?: readonly string[];
      target_keys?: readonly string[];
    };
    const paths = new Set<string>(Object.keys(parsed.finding_counts ?? {}));
    for (const entry of parsed.runtime_coverage_findings ?? []) {
      paths.add(runtimeFindingPath(entry));
    }
    for (const entry of parsed.target_keys ?? []) {
      paths.add(runtimeFindingPath(entry));
    }
    return { missingFiles: [...paths].filter((p) => !fileExists(p)).sort() };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return {
      missingFiles: [],
      parseError: `Failed to parse \`.fallow-baseline/health.json\`: ${msg}`,
    };
  }
}

/** Parses `fallow dupes --format json` output alongside its exit code. */
export function parseDupesReport(jsonText: string, exitCode: number): DupesReport {
  try {
    const parsed = JSON.parse(jsonText) as {
      clone_groups?: CloneGroup[];
      baseline_staleness?: { stale_entries?: number };
    };
    return {
      passed: exitCode === 0,
      cloneGroups: parsed.clone_groups ?? [],
      staleEntries: parsed.baseline_staleness?.stale_entries ?? 0,
    };
  } catch (error: unknown) {
    return {
      passed: exitCode === 0,
      cloneGroups: [],
      staleEntries: 0,
      parseError: error instanceof Error ? error.message : String(error),
    };
  }
}

function formatCoverageLabel(f: HealthFinding): string {
  if (f.coverage_pct !== undefined) return `${Math.round(f.coverage_pct)}%`;
  return f.coverage_source === 'estimated' ? 'est.' : '?';
}

function formatHealthAnnotation(f: HealthFinding): string {
  if ((f.crap ?? 0) >= CRAP_THRESHOLD) {
    return `::error file=${f.path},line=${f.line}::Fallow CRAP ${f.crap} >= ${CRAP_THRESHOLD} on ${f.name} (cyclomatic ${f.cyclomatic}, coverage ${formatCoverageLabel(f)})`;
  }
  return `::error file=${f.path},line=${f.line}::Fallow complexity (${f.exceeded ?? 'health'}) on ${f.name} (cyclomatic ${f.cyclomatic}, cognitive ${f.cognitive})`;
}

function appendBaselineAnnotations(out: string[], baseline?: BaselineStalenessReport): void {
  if (!baseline || baseline.passed) return;
  if ((baseline.deadCodeIssues ?? 0) > 0) {
    out.push(
      `::error file=.fallow-baseline/dead-code.json,line=1::Fallow dead-code/architecture gate failed (${baseline.deadCodeIssues} issue(s) not in baseline)`
    );
  }
  if (baseline.staleDeadCodeEntries > 0) {
    out.push(
      `::error file=.fallow-baseline/dead-code.json,line=1::Fallow stale dead-code baseline (${baseline.staleDeadCodeEntries} entry/entries no longer match)`
    );
  }
  for (const missing of baseline.missingHealthFiles) {
    out.push(
      `::error file=.fallow-baseline/health.json,line=1::Fallow stale health baseline: "${missing}" no longer exists on disk`
    );
  }
}

/** Formats GitHub Actions `::error` annotations for duplication, baseline, and CRAP findings. */
export function formatAnnotations(report: FallowPrReport): string[] {
  const out: string[] = [];
  for (const group of report.dupes.cloneGroups) {
    const first = group.instances[0];
    if (!first) continue;
    const locs = group.instances.map((i) => `${i.file}:${i.start_line}-${i.end_line}`).join(', ');
    out.push(
      `::error file=${first.file},line=${first.start_line}::Fallow duplication (${group.line_count} lines, ${group.token_count} tokens): ${locs}`
    );
  }
  appendBaselineAnnotations(out, report.baseline);
  for (const f of report.crapFindings) out.push(formatHealthAnnotation(f));
  if (report.crapUnchecked && report.crapUnchecked.length > 0) {
    const sample = report.crapUnchecked.slice(0, 8).join(', ');
    const more =
      report.crapUnchecked.length > 8 ? ` (+${report.crapUnchecked.length - 8} more)` : '';
    out.push(
      `::warning::Fallow PR CRAP coverage timed out before checking ${report.crapUnchecked.length} file(s): ${sample}${more}`
    );
  }
  return out;
}

function formatDupesSection(dupes: DupesReport): string {
  const lines = ['### Duplication', ''];
  if (dupes.parseError) {
    lines.push(`Failed to parse \`fallow dupes\` output: ${dupes.parseError}`, '');
  }
  if (dupes.cloneGroups.length > 0) {
    lines.push('| Locations | Lines | Tokens |', '|:----------|------:|-------:|');
    for (const group of dupes.cloneGroups) {
      const locs = group.instances
        .map((i) => `\`${i.file}:${i.start_line}-${i.end_line}\``)
        .join('<br>');
      lines.push(`| ${locs} | ${group.line_count} | ${group.token_count} |`);
    }
    lines.push(
      '',
      '**How to fix:** extract the repeated code into a shared helper (move to `packages/shared` if shared across diagram packages). If the clone is intentional (D664), update the baseline with `pnpm exec fallow dupes --save-baseline .fallow-baseline/dupes.json` and explain why in the PR body.',
      ''
    );
  }
  if (dupes.staleEntries > 0) {
    lines.push(
      `- **Stale dupes baseline:** ${dupes.staleEntries} entry/entries in \`.fallow-baseline/dupes.json\` no longer match. Prune with \`pnpm exec fallow dupes --save-baseline .fallow-baseline/dupes.json\`.`,
      ''
    );
  }
  return lines.join('\n');
}

function formatBaselineSection(baseline: BaselineStalenessReport): string {
  const lines = ['### Baselines & whole-tree dead code', ''];
  if (baseline.parseError) lines.push(baseline.parseError, '');
  if ((baseline.deadCodeIssues ?? 0) > 0) {
    lines.push(
      `- **Dead-code / architecture issues not in baseline:** ${baseline.deadCodeIssues} issue(s) against \`.fallow-baseline/dead-code.json\` (run \`pnpm exec fallow dead-code --baseline .fallow-baseline/dead-code.json\` to inspect).`,
      ''
    );
  }
  if (baseline.staleDeadCodeEntries > 0) {
    lines.push(
      `- **Stale dead-code baseline:** ${baseline.staleDeadCodeEntries} entry/entries in \`.fallow-baseline/dead-code.json\` no longer match. Prune with \`pnpm exec fallow dead-code --save-baseline .fallow-baseline/dead-code.json\`.`,
      ''
    );
  }
  if (baseline.missingHealthFiles.length > 0) {
    lines.push(
      '- **Deleted/renamed files in `.fallow-baseline/health.json`:** remove these obsolete entries:',
      ...baseline.missingHealthFiles.map((file) => `  - \`${file}\``),
      ''
    );
  }
  return lines.join('\n');
}

function formatCrapSection(findings: readonly HealthFinding[]): string {
  const lines = [
    '### Health & CRAP (complexity + test coverage)',
    '',
    '| File | Function | Cyclomatic | Cognitive | Coverage | CRAP | Lines |',
    '|:-----|:---------|----------:|---------:|---------:|-----:|------:|',
  ];
  for (const f of findings) {
    const cov =
      f.coverage_pct === undefined ? formatCoverageLabel(f) : `${Math.round(f.coverage_pct)}%`;
    const crap = f.crap === undefined ? '—' : `**${f.crap}**`;
    lines.push(
      `| \`${f.path}:${f.line}\` | \`${f.name}\` | ${f.cyclomatic} | ${f.cognitive} | ${cov} | ${crap} | ${f.line_count} |`
    );
  }
  lines.push(
    '',
    '**How to fix:** add unit test coverage for the uncovered branches of the function(s) above, or simplify them below cyclomatic complexity 5 (max possible CRAP at cyclomatic 4 is 20 < 30; keep cognitive ≤ 15). Note: ES `#private` methods are emitted as `(anonymous)` by V8 coverage (`est.`), so keep them at cyclomatic ≤ 4 or extract pure helpers with unit tests.',
    ''
  );
  return lines.join('\n');
}

function formatDupesStatus(dupes: DupesReport): string {
  if (dupes.passed) return '✅ pass';
  const stale = dupes.staleEntries > 0 ? `, ${dupes.staleEntries} stale baseline` : '';
  return `❌ ${dupes.cloneGroups.length} new clone group(s)${stale}`;
}

function formatBaselineStatus(baseline?: BaselineStalenessReport): string {
  if (!baseline || baseline.passed) return '✅ pass';
  const parts: string[] = [];
  if ((baseline.deadCodeIssues ?? 0) > 0) {
    parts.push(`${baseline.deadCodeIssues} dead-code issue(s)`);
  }
  if (baseline.staleDeadCodeEntries > 0)
    parts.push(`${baseline.staleDeadCodeEntries} stale dead-code`);
  if (baseline.missingHealthFiles.length > 0) {
    parts.push(`${baseline.missingHealthFiles.length} deleted health path(s)`);
  }
  if (baseline.parseError) parts.push('parse error');
  return `❌ ${parts.join(', ')}`;
}

function formatCrapStatus(report: FallowPrReport): string {
  if (report.crapError) return '❌ coverage measurement failed';
  if (report.crapFindings.length > 0) {
    return `❌ ${report.crapFindings.length} function(s) above health/CRAP threshold`;
  }
  if (report.crapUnchecked && report.crapUnchecked.length > 0) {
    return `⚠️ partial (${report.crapUnchecked.length} file(s) unchecked after timeout)`;
  }
  return report.crapSkipped ? '⏭️ skipped (no changed functions with cyclomatic ≥ 5)' : '✅ pass';
}

function formatFailureSections(report: FallowPrReport): string[] {
  const sections: string[] = [];
  if (!report.auditPassed && report.auditSummary.trim()) {
    sections.push('### Structural audit', '', report.auditSummary.trim(), '');
  }
  if (!report.dupes.passed) sections.push(formatDupesSection(report.dupes));
  if (report.baseline && !report.baseline.passed) {
    sections.push(formatBaselineSection(report.baseline));
  }
  if (report.crapFindings.length > 0) sections.push(formatCrapSection(report.crapFindings));
  if (report.crapError) {
    sections.push('### CRAP coverage error', '', report.crapError, '');
  }
  if (report.crapNote) sections.push(`> ${report.crapNote}`, '');
  return sections;
}

/** Renders the Markdown summary written to `$GITHUB_STEP_SUMMARY` and the sticky PR comment. */
export function formatPrComment(
  report: FallowPrReport,
  maxChars: number = MAX_COMMENT_CHARS
): string {
  if (report.passed) {
    const note = report.crapNote ? `\n\n_${report.crapNote}_` : '';
    return [
      PR_COMMENT_MARKER,
      `✅ **Fallow PR audit passed** (${report.elapsedSeconds.toFixed(1)} s) — structural audit, duplication, and CRAP checks are all green.${note}`,
    ].join('\n');
  }

  const body = [
    PR_COMMENT_MARKER,
    '## 🌿 Fallow PR audit failed',
    '',
    `- **Structural audit (dead code, cycles, boundaries, complexity):** ${report.auditPassed ? '✅ pass' : '❌ failed'}`,
    `- **Duplication:** ${formatDupesStatus(report.dupes)}`,
    `- **Baselines (dead-code staleness, deleted health paths):** ${formatBaselineStatus(report.baseline)}`,
    `- **Health & CRAP (complexity + coverage):** ${formatCrapStatus(report)}`,
    '',
    ...formatFailureSections(report),
    '**Reproduce locally:**',
    '```bash',
    'pnpm exec tsx tools/ci/fallow-pr-cli.ts --base origin/develop',
    '```',
  ].join('\n');

  if (body.length <= maxChars) return body;
  return `${body.slice(0, maxChars)}\n\n_Truncated; see the Structural audit job summary for the full report._`;
}

const okTag = (ok: boolean): string => (ok ? 'ok' : 'fail');

function formatCrapTag(report: FallowPrReport): string {
  if (report.crapError) return 'error';
  if (report.crapFindings.length > 0) return String(report.crapFindings.length);
  if (report.crapSkipped && report.crapNote) return 'skipped';
  if (report.crapUnchecked && report.crapUnchecked.length > 0) return 'partial';
  return '0';
}

/** Formats the single-line console verdict (plus any skip/timeout note) emitted by `fallow-pr-cli.ts`. */
export function formatConsoleLine(report: FallowPrReport): string {
  const verdict = report.passed ? 'passed' : 'failed';
  const baselineOk = report.baseline ? report.baseline.passed : true;
  const note = report.crapNote ? `\nfallow-pr: note: ${report.crapNote}` : '';
  return `fallow-pr: ${verdict} in ${report.elapsedSeconds.toFixed(1)} s (audit=${okTag(report.auditPassed)}, dupes=${okTag(report.dupes.passed)}, baseline=${okTag(baselineOk)}, crap=${formatCrapTag(report)})${note}\n`;
}
