/**
 * `pnpm exec tsx tools/ci/fallow-pr-cli.ts [--base <ref>] [--summary-file <path>] [--skip-crap]`
 *
 * Runs the PR fallow gate (D896):
 * 1. `fallow audit -c .fallowrc.pr.json --base <ref>` (dead code, cycles, boundaries, complexity)
 * 2. `fallow dupes --baseline .fallow-baseline/dupes.json --fail-on-issues` (new clones & stale dupes)
 * 3. Bounded, package-scoped Vitest coverage + `fallow health --baseline .fallow-baseline/health.json`
 *    for exact CRAP on changed files containing functions with cyclomatic at least 5.
 */
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  complexCandidatePaths,
  coveragePlan,
  filterCrapFindings,
  findMissingHealthBaselinePaths,
  formatAnnotations,
  formatConsoleLine,
  formatPrComment,
  isCrapCandidatePath,
  isFastCoverageSpec,
  mergeHealthFindings,
  parseCliArgs,
  parseDeadCodeStaleness,
  parseDupesReport,
  parseHealthFindings,
  type BaselineStalenessReport,
  type CoveragePlan,
  type DupesReport,
  type FallowPrReport,
  type HealthFinding,
  type HealthParseResult,
} from './fallow-pr.ts';
import { git, lines, ROOT } from './scope-git.ts';

const COVERAGE_BUDGET_MS = 150_000;
const WIDEN_CUTOFF_MS = 60_000;
const MAX_BUFFER = 64 * 1024 * 1024;

interface ExecResult {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
}

function isTimeoutError(error: Error | undefined): boolean {
  return error !== undefined && (error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
}

function runPnpm(args: readonly string[], timeout?: number): ExecResult {
  const res = spawnSync('pnpm', args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
    timeout,
  });
  return {
    status: res.status ?? 1,
    stdout: res.stdout,
    stderr: res.stderr,
    timedOut: isTimeoutError(res.error),
  };
}

function runAudit(base: string): { passed: boolean; summary: string } {
  const ann = runPnpm([
    'exec',
    'fallow',
    'audit',
    '-c',
    '.fallowrc.pr.json',
    '--base',
    base,
    '--quiet',
    '--format',
    'github-annotations',
  ]);
  if (ann.stdout) process.stdout.write(ann.stdout);
  if (ann.status === 0) return { passed: true, summary: '' };
  const md = runPnpm([
    'exec',
    'fallow',
    'audit',
    '-c',
    '.fallowrc.pr.json',
    '--base',
    base,
    '--quiet',
    '--format',
    'github-summary',
  ]);
  return { passed: false, summary: md.stdout || ann.stderr };
}

function runDupes(): DupesReport {
  const res = runPnpm([
    'exec',
    'fallow',
    'dupes',
    '--quiet',
    '--baseline',
    '.fallow-baseline/dupes.json',
    '--fail-on-issues',
    '--fail-on-stale-baseline',
    '--format',
    'json',
  ]);
  return parseDupesReport(res.stdout, res.status);
}

function checkMissingHealthPaths(): {
  readonly missingFiles: string[];
  readonly parseError?: string;
} {
  const healthPath = join(ROOT, '.fallow-baseline', 'health.json');
  if (!existsSync(healthPath)) return { missingFiles: [] };
  return findMissingHealthBaselinePaths(readFileSync(healthPath, 'utf8'), (file) =>
    existsSync(join(ROOT, file))
  );
}

function combineParseErrors(a?: string, b?: string): string | undefined {
  if (a && b) return `${a}\n${b}`;
  return a ?? b;
}

function isBaselineClean(stale: number, issues: number, missing: number, error?: string): boolean {
  return stale === 0 && issues === 0 && missing === 0 && error === undefined;
}

function runBaselineCheck(): BaselineStalenessReport {
  const res = runPnpm([
    'exec',
    'fallow',
    'dead-code',
    '--quiet',
    '--baseline',
    '.fallow-baseline/dead-code.json',
    '--fail-on-stale-baseline',
    '--format',
    'json',
  ]);
  const deadCode = parseDeadCodeStaleness(res.stdout, res.status);
  const health = checkMissingHealthPaths();
  const parseError = combineParseErrors(deadCode.parseError, health.parseError);
  const passed = isBaselineClean(
    deadCode.staleEntries,
    deadCode.deadCodeIssues,
    health.missingFiles.length,
    parseError
  );
  return {
    passed,
    staleDeadCodeEntries: deadCode.staleEntries,
    deadCodeIssues: deadCode.deadCodeIssues,
    missingHealthFiles: health.missingFiles,
    ...(parseError === undefined ? {} : { parseError }),
  };
}

/**
 * Whole-tree pure complexity check (`--complexity --max-crap 999999`, ~0.7 s, no Vitest): catches
 * cyclomatic/cognitive/file-lines findings not in `.fallow-baseline/health.json` (including
 * `worsened` and moved/renamed `inherited` functions) unconditionally, even when scoped Vitest
 * coverage times out or `--skip-crap` is set.
 */
function runStaticComplexityCheck(): HealthParseResult {
  const res = runPnpm([
    'exec',
    'fallow',
    'health',
    '--quiet',
    '--complexity',
    '--max-crap',
    '999999',
    '--baseline',
    '.fallow-baseline/health.json',
    '--format',
    'json',
  ]);
  const parsed = parseHealthFindings(res.stdout, res.status);
  if (parsed.error) return { findings: [], error: appendDetail(parsed.error, res.stderr) };
  return parsed;
}

function appendDetail(message: string, stderr: string): string {
  const tail = stderr.trim().slice(-1000);
  return tail ? `${message}\n\n\`\`\`\n${tail}\n\`\`\`` : message;
}

interface CandidateDiscovery {
  readonly candidates: readonly string[];
  readonly error?: string;
}

function crapCandidates(base: string): CandidateDiscovery {
  const diff = git(['diff', '--name-only', '--diff-filter=d', base, 'HEAD']);
  if (diff.status !== 0) return { candidates: [] };
  const changed = new Set(lines(diff.stdout).filter(isCrapCandidatePath));
  if (changed.size === 0) return { candidates: [] };
  const health = runPnpm([
    'exec',
    'fallow',
    'health',
    '--complexity',
    '--changed-since',
    base,
    '--max-crap',
    '1',
    '--quiet',
    '--format',
    'json',
  ]);
  const parsed = parseHealthFindings(health.stdout, health.status);
  if (parsed.error) {
    return { candidates: [], error: appendDetail(parsed.error, health.stderr) };
  }
  return { candidates: complexCandidatePaths(parsed.findings, changed) };
}

function listConformanceDirs(): string[] {
  const dir = join(ROOT, 'packages', 'conformance', 'src');
  return existsSync(dir) ? readdirSync(dir) : [];
}

interface MeasureResult {
  readonly findings: HealthFinding[];
  readonly timedOut: boolean;
  readonly error?: string;
}

function formatCoverageError(res: ExecResult): string {
  const detail = `${res.stderr}\n${res.stdout}`.trim().slice(-1500);
  const block = detail ? `\n\n\`\`\`\n${detail}\n\`\`\`` : '';
  return `Vitest exited with code ${res.status} without writing \`coverage-final.json\`.${block}`;
}

function readHealthFindings(candidates: readonly string[], covFile?: string): MeasureResult {
  const args = [
    'exec',
    'fallow',
    'health',
    '--quiet',
    '--complexity',
    '--baseline',
    '.fallow-baseline/health.json',
    ...(covFile ? ['--coverage', covFile] : []),
    '--format',
    'json',
  ];
  const health = runPnpm(args);
  const parsed = parseHealthFindings(health.stdout, health.status);
  if (parsed.error) {
    return { findings: [], timedOut: false, error: appendDetail(parsed.error, health.stderr) };
  }
  return {
    findings: filterCrapFindings(parsed.findings, new Set(candidates)),
    timedOut: false,
  };
}

function expandTarget(target: string): string[] {
  if (target.endsWith('.spec.ts')) return [target];
  const listed = git(['ls-files', '--', target]);
  if (listed.status !== 0) return [target];
  const specs = lines(listed.stdout).filter(isFastCoverageSpec);
  return specs.length > 0 ? specs : [target];
}

function measureCrap(
  candidates: readonly string[],
  plan: CoveragePlan,
  timeoutMs: number
): MeasureResult {
  const covDir = mkdtempSync(join(tmpdir(), 'fallow-pr-cov-'));
  try {
    const vitestArgs = [
      'vitest',
      'run',
      '--coverage',
      '--coverage.provider=v8',
      '--coverage.reporter=json',
      '--coverage.reportOnFailure=true',
      `--coverage.reportsDirectory=${covDir}`,
      '--testTimeout=20000',
      '--passWithNoTests',
      '--reporter=dot',
      ...candidates.map((file) => `--coverage.include=${file}`),
      ...plan.projects.flatMap((p) => ['--project', p]),
      ...plan.targets.flatMap(expandTarget),
    ];
    const covRun = runPnpm(vitestArgs, timeoutMs);
    const covFile = join(covDir, 'coverage-final.json');
    if (covRun.timedOut) return { findings: [], timedOut: true };
    if (!existsSync(covFile)) {
      return { findings: [], timedOut: false, error: formatCoverageError(covRun) };
    }
    return readHealthFindings(candidates, covFile);
  } finally {
    rmSync(covDir, { recursive: true, force: true });
  }
}

interface CrapCheckResult {
  readonly findings: readonly HealthFinding[];
  readonly skipped: boolean;
  readonly note?: string;
  readonly error?: string;
}

function shouldWiden(
  findings: readonly HealthFinding[],
  canWiden: boolean,
  elapsedMs: number
): boolean {
  return findings.length > 0 && canWiden && elapsedMs < WIDEN_CUTOFF_MS;
}

function widenCrap(
  narrowFindings: readonly HealthFinding[],
  confDirs: readonly string[],
  remainingMs: number
): CrapCheckResult {
  const remaining = [...new Set(narrowFindings.map((f) => f.path))];
  const wide = coveragePlan(remaining, confDirs, 'wide');
  const second = measureCrap(remaining, wide, remainingMs);
  if (second.timedOut) {
    return {
      findings: narrowFindings,
      skipped: false,
      note: 'Widened package coverage timed out; showing narrow-scope CRAP results.',
    };
  }
  if (second.error) {
    return { findings: narrowFindings, skipped: false, error: second.error };
  }
  return { findings: second.findings, skipped: false };
}

function finishNarrowMeasurement(
  candidates: readonly string[],
  narrow: CoveragePlan,
  confDirs: readonly string[]
): CrapCheckResult {
  const started = performance.now();
  const first = measureCrap(candidates, narrow, COVERAGE_BUDGET_MS);
  if (first.timedOut) {
    return {
      findings: [],
      skipped: true,
      note: 'Scoped coverage exceeded 150 s PR budget; exact CRAP will be checked nightly.',
    };
  }
  if (first.error) return { findings: [], skipped: false, error: first.error };
  const elapsed = performance.now() - started;
  if (!shouldWiden(first.findings, narrow.canWiden, elapsed)) {
    return { findings: first.findings, skipped: false };
  }
  return widenCrap(first.findings, confDirs, COVERAGE_BUDGET_MS - Math.round(elapsed));
}

function evaluateUnmappedCandidates(candidates: readonly string[]): CrapCheckResult {
  const res = readHealthFindings(candidates);
  if (res.error) return { findings: [], skipped: false, error: res.error };
  return {
    findings: res.findings,
    skipped: false,
    note: 'No package test target mapped for changed file(s); evaluated against static 0%-coverage health baseline.',
  };
}

function evaluateCandidates(candidates: readonly string[]): CrapCheckResult {
  const confDirs = listConformanceDirs();
  const narrow = coveragePlan(candidates, confDirs, 'narrow');
  if (narrow.targets.length === 0) return evaluateUnmappedCandidates(candidates);
  return finishNarrowMeasurement(candidates, narrow, confDirs);
}

function runScopedCrap(base: string, skipCrap: boolean): CrapCheckResult {
  if (skipCrap) return { findings: [], skipped: true, note: 'CRAP check skipped (`--skip-crap`).' };
  const found = crapCandidates(base);
  if (found.error) return { findings: [], skipped: false, error: found.error };
  if (found.candidates.length === 0) return { findings: [], skipped: true };
  return evaluateCandidates(found.candidates);
}

function runCrapCheck(base: string, skipCrap: boolean): CrapCheckResult {
  const complexity = runStaticComplexityCheck();
  const scoped = runScopedCrap(base, skipCrap);
  const error = combineParseErrors(complexity.error, scoped.error);
  return {
    findings: mergeHealthFindings(complexity.findings, scoped.findings),
    skipped: scoped.skipped,
    ...(scoped.note === undefined ? {} : { note: scoped.note }),
    ...(error === undefined ? {} : { error }),
  };
}

function emitReport(report: FallowPrReport, summaryFile?: string): void {
  for (const annotation of formatAnnotations(report)) process.stdout.write(`${annotation}\n`);
  if (summaryFile) writeFileSync(summaryFile, `${formatPrComment(report)}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `${formatPrComment(report, Number.POSITIVE_INFINITY)}\n`
    );
  }
}

function optionalCrapFields(crap: CrapCheckResult): Pick<FallowPrReport, 'crapNote' | 'crapError'> {
  return {
    ...(crap.note === undefined ? {} : { crapNote: crap.note }),
    ...(crap.error === undefined ? {} : { crapError: crap.error }),
  };
}

function isCleanCrap(crap: CrapCheckResult): boolean {
  return crap.findings.length === 0 && crap.error === undefined;
}

function assembleReport(
  base: string,
  audit: { readonly passed: boolean; readonly summary: string },
  dupes: DupesReport,
  baseline: BaselineStalenessReport,
  crap: CrapCheckResult,
  elapsedSeconds: number
): FallowPrReport {
  return {
    passed: audit.passed && dupes.passed && baseline.passed && isCleanCrap(crap),
    base,
    auditPassed: audit.passed,
    auditSummary: audit.summary,
    dupes,
    baseline,
    crapFindings: crap.findings,
    crapSkipped: crap.skipped,
    ...optionalCrapFields(crap),
    elapsedSeconds,
  };
}

function main(): number {
  const args = parseCliArgs(process.argv.slice(2));
  const started = performance.now();
  const audit = runAudit(args.base);
  const dupes = runDupes();
  const baseline = runBaselineCheck();
  const crap = runCrapCheck(args.base, args.skipCrap);
  const report = assembleReport(
    args.base,
    audit,
    dupes,
    baseline,
    crap,
    (performance.now() - started) / 1000
  );
  emitReport(report, args.summaryFile);
  process.stdout.write(formatConsoleLine(report));
  return report.passed ? 0 : 1;
}

process.exitCode = main();
