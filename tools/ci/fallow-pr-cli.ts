/**
 * `pnpm exec tsx tools/ci/fallow-pr-cli.ts [--base <ref>] [--summary-file <path>] [--skip-crap]`
 *
 * Runs the PR fallow gate (D893):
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
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  coveragePlan,
  filterCrapFindings,
  formatAnnotations,
  formatPrComment,
  isCrapCandidatePath,
  parseCliArgs,
  parseDupesReport,
  parseHealthFindings,
  type CoveragePlan,
  type DupesReport,
  type FallowPrReport,
  type HealthFinding,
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
    '--format',
    'json',
  ]);
  return parseDupesReport(res.stdout, res.status);
}

function crapCandidates(base: string): string[] {
  const diff = git(['diff', '--name-only', '--diff-filter=d', base, 'HEAD']);
  if (diff.status !== 0) return [];
  const changed = new Set(lines(diff.stdout).filter(isCrapCandidatePath));
  if (changed.size === 0) return [];
  const health = runPnpm([
    'exec',
    'fallow',
    'health',
    '--changed-since',
    base,
    '--max-cyclomatic',
    '4',
    '--quiet',
    '--format',
    'json',
  ]);
  const complexPaths = new Set(parseHealthFindings(health.stdout).map((f) => f.path));
  return [...changed].filter((file) => complexPaths.has(file)).sort();
}

function listConformanceDirs(): string[] {
  const dir = join(ROOT, 'packages', 'conformance', 'src');
  return existsSync(dir) ? readdirSync(dir) : [];
}

function measureCrap(
  candidates: readonly string[],
  plan: CoveragePlan,
  timeoutMs: number
): { findings: HealthFinding[]; timedOut: boolean } {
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
      '--passWithNoTests',
      '--reporter=dot',
      ...candidates.map((file) => `--coverage.include=${file}`),
      ...plan.projects.flatMap((p) => ['--project', p]),
      ...plan.targets,
    ];
    const covRun = runPnpm(vitestArgs, timeoutMs);
    const covFile = join(covDir, 'coverage-final.json');
    if (covRun.timedOut || !existsSync(covFile)) {
      return { findings: [], timedOut: covRun.timedOut };
    }
    const health = runPnpm([
      'exec',
      'fallow',
      'health',
      '--quiet',
      '--baseline',
      '.fallow-baseline/health.json',
      '--coverage',
      covFile,
      '--format',
      'json',
    ]);
    return {
      findings: filterCrapFindings(parseHealthFindings(health.stdout), new Set(candidates)),
      timedOut: false,
    };
  } finally {
    rmSync(covDir, { recursive: true, force: true });
  }
}

interface CrapCheckResult {
  readonly findings: readonly HealthFinding[];
  readonly skipped: boolean;
  readonly note?: string;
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
  return { findings: second.findings, skipped: false };
}

function evaluateCandidates(candidates: readonly string[]): CrapCheckResult {
  const confDirs = listConformanceDirs();
  const narrow = coveragePlan(candidates, confDirs, 'narrow');
  if (narrow.targets.length === 0) {
    return {
      findings: [],
      skipped: true,
      note: 'No package test target mapped for changed file(s); exact CRAP checked nightly.',
    };
  }
  const started = performance.now();
  const first = measureCrap(candidates, narrow, COVERAGE_BUDGET_MS);
  if (first.timedOut) {
    return {
      findings: [],
      skipped: true,
      note: 'Scoped coverage exceeded 150 s PR budget; exact CRAP will be checked nightly.',
    };
  }
  const elapsed = performance.now() - started;
  if (!shouldWiden(first.findings, narrow.canWiden, elapsed)) {
    return { findings: first.findings, skipped: false };
  }
  return widenCrap(first.findings, confDirs, COVERAGE_BUDGET_MS - Math.round(elapsed));
}

function runCrapCheck(base: string, skipCrap: boolean): CrapCheckResult {
  if (skipCrap) return { findings: [], skipped: true, note: 'CRAP check skipped (`--skip-crap`).' };
  const candidates = crapCandidates(base);
  if (candidates.length === 0) return { findings: [], skipped: true };
  return evaluateCandidates(candidates);
}

function emitReport(report: FallowPrReport, summaryFile?: string): void {
  for (const annotation of formatAnnotations(report)) process.stdout.write(`${annotation}\n`);
  const markdown = formatPrComment(report);
  if (summaryFile) writeFileSync(summaryFile, `${markdown}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  }
}

function formatConsoleLine(report: FallowPrReport): string {
  const verdict = report.passed ? 'passed' : 'failed';
  const auditTag = report.auditPassed ? 'ok' : 'fail';
  const dupesTag = report.dupes.passed ? 'ok' : 'fail';
  return `fallow-pr: ${verdict} in ${report.elapsedSeconds.toFixed(1)} s (audit=${auditTag}, dupes=${dupesTag}, crap=${report.crapFindings.length})\n`;
}

function assembleReport(
  base: string,
  audit: { readonly passed: boolean; readonly summary: string },
  dupes: DupesReport,
  crap: CrapCheckResult,
  elapsedSeconds: number
): FallowPrReport {
  const passed = audit.passed && dupes.passed && crap.findings.length === 0;
  return {
    passed,
    base,
    auditPassed: audit.passed,
    auditSummary: audit.summary,
    dupes,
    crapFindings: crap.findings,
    crapSkipped: crap.skipped,
    ...(crap.note === undefined ? {} : { crapNote: crap.note }),
    elapsedSeconds,
  };
}

function main(): number {
  const args = parseCliArgs(process.argv.slice(2));
  const started = performance.now();
  const audit = runAudit(args.base);
  const dupes = runDupes();
  const crap = runCrapCheck(args.base, args.skipCrap);
  const report = assembleReport(
    args.base,
    audit,
    dupes,
    crap,
    (performance.now() - started) / 1000
  );
  emitReport(report, args.summaryFile);
  process.stdout.write(formatConsoleLine(report));
  return report.passed ? 0 : 1;
}

process.exitCode = main();
