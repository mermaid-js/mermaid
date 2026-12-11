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
  readonly crapFindings: readonly HealthFinding[];
  readonly crapSkipped: boolean;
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
const IGNORED_CRAP_PATH =
  /(?:^|\/)(?:generated|fixtures|v12-specs|testing|__tests__)\/|\.(?:spec|test)\.[cm]?[jt]sx?$|^packages\/(?:docs|examples)\//;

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

interface SingleTarget {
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

const SLOW_COVERAGE_SPEC = /(?:^|\/)(?:property|grid\.ddlt)\.spec\.ts$/;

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
  const sub = parts[2] === 'src' ? parts[3] : undefined;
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
  const projects = pkg === 'plugin-interactions' ? ['workspace', 'gantt-utc'] : ['workspace'];
  return { targets: [`packages/${pkg}`], projects, canWiden: false };
}

function targetForFile(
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
  return { targets: [...targets].sort(), projects: [...projects].sort(), canWiden };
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

/** Keeps only exact Istanbul-measured CRAP findings (at least 30) in the changed candidate files. */
export function filterCrapFindings(
  findings: readonly HealthFinding[],
  changed: ReadonlySet<string>
): HealthFinding[] {
  return findings.filter(
    (f) =>
      changed.has(f.path) && f.coverage_source === 'istanbul' && (f.crap ?? 0) >= CRAP_THRESHOLD
  );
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

/** Formats GitHub Actions `::error` annotations for duplication and CRAP findings. */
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
  for (const f of report.crapFindings) {
    const cov = f.coverage_pct === undefined ? '?' : `${Math.round(f.coverage_pct)}%`;
    out.push(
      `::error file=${f.path},line=${f.line}::Fallow CRAP ${f.crap} >= ${CRAP_THRESHOLD} on ${f.name} (cyclomatic ${f.cyclomatic}, coverage ${cov})`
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

function formatCrapSection(findings: readonly HealthFinding[]): string {
  const lines = [
    '### CRAP (complexity + test coverage)',
    '',
    '| File | Function | Cyclomatic | Cognitive | Coverage | CRAP | Lines |',
    '|:-----|:---------|----------:|---------:|---------:|-----:|------:|',
  ];
  for (const f of findings) {
    const cov = f.coverage_pct === undefined ? '0%' : `${Math.round(f.coverage_pct)}%`;
    lines.push(
      `| \`${f.path}:${f.line}\` | \`${f.name}\` | ${f.cyclomatic} | ${f.cognitive} | ${cov} | **${f.crap}** | ${f.line_count} |`
    );
  }
  lines.push(
    '',
    '**How to fix:** add unit test coverage for the uncovered branches of the function(s) above, or simplify them below cyclomatic complexity 5 (max possible CRAP at cyclomatic 4 is 20 < 30).',
    ''
  );
  return lines.join('\n');
}

function formatDupesStatus(dupes: DupesReport): string {
  if (dupes.passed) return '✅ pass';
  const stale = dupes.staleEntries > 0 ? `, ${dupes.staleEntries} stale baseline` : '';
  return `❌ ${dupes.cloneGroups.length} new clone group(s)${stale}`;
}

function formatCrapStatus(report: FallowPrReport): string {
  if (report.crapError) return '❌ coverage measurement failed';
  if (report.crapFindings.length > 0) {
    return `❌ ${report.crapFindings.length} function(s) at CRAP ≥ ${CRAP_THRESHOLD}`;
  }
  return report.crapSkipped ? '⏭️ skipped (no changed functions with cyclomatic ≥ 5)' : '✅ pass';
}

function formatFailureSections(report: FallowPrReport): string[] {
  const sections: string[] = [];
  if (!report.auditPassed && report.auditSummary.trim()) {
    sections.push('### Structural audit', '', report.auditSummary.trim(), '');
  }
  if (!report.dupes.passed) sections.push(formatDupesSection(report.dupes));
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
    `- **CRAP (complexity + coverage):** ${formatCrapStatus(report)}`,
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
