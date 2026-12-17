/**
 * `pnpm exec tsx tools/ci/fallow-pr-cli.ts [--base <ref>] [--summary-file <path>] [--skip-crap]`
 *
 * Runs the PR fallow gate (D896):
 * 1. `fallow audit -c .fallowrc.pr.json --base <ref>` (dead code, cycles, boundaries, complexity)
 * 2. `fallow dupes --baseline .fallow-baseline/dupes.json --fail-on-issues` (new clones & stale dupes)
 * 3. Whole-tree dead-code baseline + deleted health-baseline paths + unconditional static
 *    complexity & ES `#private` CRAP + orphaned `coverage_tier: "none"` candidate discovery
 * 4. Fastest-first chunked Vitest coverage + `fallow health --baseline .fallow-baseline/health.json`
 *    for exact CRAP on changed (and newly orphaned) files containing functions with cyclomatic at least 5.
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
  filterStaticPrivateCrapFindings,
  findMissingHealthBaselinePaths,
  formatAnnotations,
  formatConsoleLine,
  formatPrComment,
  isCrapCandidatePath,
  isFastCoverageSpec,
  mergeHealthFindings,
  orphanStaticCrapPaths,
  parseCliArgs,
  parseDeadCodeStaleness,
  parseDupesReport,
  parseHealthFindings,
  type BaselineStalenessReport,
  type DupesReport,
  type FallowPrReport,
  type HealthFinding,
  type HealthParseResult,
} from './fallow-pr.ts';
import {
  buildChunkedCrapResult,
  formatTimeoutNote,
  planCoverageChunks,
  shouldWidenChunk,
  type ChunkedCrapResult,
  type CoverageChunk,
} from './fallow-pr-plan.ts';
import { git, lines, ROOT } from './scope-git.ts';
import { runProcessSplit } from '../workspace/parallel.ts';

const COVERAGE_BUDGET_MS = 210_000;
const MIN_CHUNK_BUDGET_MS = 15_000;
const WIDEN_CUTOFF_MS = 90_000;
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

async function runPnpmAsync(args: readonly string[]): Promise<ExecResult> {
  const res = await runProcessSplit('pnpm', args, ROOT);
  return { status: res.code, stdout: res.stdout, stderr: res.stderr, timedOut: false };
}

async function runAudit(
  base: string
): Promise<{ passed: boolean; summary: string; annotations: string }> {
  const ann = await runPnpmAsync([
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
  if (ann.status === 0) return { passed: true, summary: '', annotations: ann.stdout };
  const md = await runPnpmAsync([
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
  return { passed: false, summary: md.stdout || ann.stderr, annotations: ann.stdout };
}

async function runDupes(): Promise<DupesReport> {
  const res = await runPnpmAsync([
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

async function runBaselineCheck(): Promise<BaselineStalenessReport> {
  const res = await runPnpmAsync([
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

function appendDetail(message: string, stderr: string): string {
  const tail = stderr.trim().slice(-1000);
  return tail ? `${message}\n\n\`\`\`\n${tail}\n\`\`\`` : message;
}

async function runHealthJsonAsync(extraArgs: readonly string[]): Promise<HealthParseResult> {
  const res = await runPnpmAsync([
    'exec',
    'fallow',
    'health',
    '--quiet',
    '--complexity',
    ...extraArgs,
    '--format',
    'json',
  ]);
  const parsed = parseHealthFindings(res.stdout, res.status);
  if (parsed.error) return { findings: [], error: appendDetail(parsed.error, res.stderr) };
  return parsed;
}

/**
 * Whole-tree pure complexity check (`--max-crap 999999`, ~0.7 s, no Vitest): catches
 * cyclomatic/cognitive/file-lines findings not in `.fallow-baseline/health.json` unconditionally.
 */
function runStaticComplexityCheck(): Promise<HealthParseResult> {
  return runHealthJsonAsync(['--max-crap', '999999', '--baseline', '.fallow-baseline/health.json']);
}

/**
 * Whole-tree static health pass (~0.7 s, run in parallel): supplies deterministic `#private` CRAP
 * findings (V8 never names `#private` methods) and unchanged files dropped to `coverage_tier: none`.
 */
function runStaticHealthCheck(): Promise<HealthParseResult> {
  return runHealthJsonAsync(['--baseline', '.fallow-baseline/health.json']);
}

function changedCrapPaths(base: string): Set<string> {
  const diff = git(['diff', '--name-only', '--diff-filter=d', base, 'HEAD']);
  if (diff.status !== 0) return new Set();
  return new Set(lines(diff.stdout).filter(isCrapCandidatePath));
}

interface CandidateDiscovery {
  readonly candidates: readonly string[];
  readonly error?: string;
}

async function discoverChangedCandidates(
  base: string,
  changed: ReadonlySet<string>,
  skipCrap: boolean
): Promise<CandidateDiscovery> {
  if (skipCrap || changed.size === 0) return { candidates: [] };
  const parsed = await runHealthJsonAsync(['--changed-since', base, '--max-crap', '1']);
  if (parsed.error) return { candidates: [], error: parsed.error };
  return { candidates: complexCandidatePaths(parsed.findings, changed) };
}

function listConformanceDirs(): string[] {
  const dir = join(ROOT, 'packages', 'conformance', 'src');
  return existsSync(dir) ? readdirSync(dir) : [];
}

function loadSpecDurations(): Readonly<Record<string, number>> {
  const file = join(ROOT, 'tools', 'ci', 'test-durations.json');
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Record<string, number>;
  } catch {
    return {};
  }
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

function measureSpecs(
  candidates: readonly string[],
  projects: readonly string[],
  specs: readonly string[],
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
      ...projects.flatMap((p) => ['--project', p]),
      ...specs,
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

function widenChunkFindings(
  narrowFindings: readonly HealthFinding[],
  confDirs: readonly string[],
  remainingMs: number
): {
  readonly findings: readonly HealthFinding[];
  readonly note?: string;
  readonly error?: string;
} {
  const remaining = [...new Set(narrowFindings.map((f) => f.path))];
  const wide = coveragePlan(remaining, confDirs, 'wide');
  const second = measureSpecs(
    remaining,
    wide.projects,
    wide.targets.flatMap(expandTarget),
    remainingMs
  );
  if (second.timedOut) {
    return {
      findings: narrowFindings,
      note: 'Widened package coverage timed out; showing narrow-scope CRAP results.',
    };
  }
  if (second.error) return { findings: narrowFindings, error: second.error };
  return { findings: second.findings };
}

function remainingCandidates(chunks: readonly CoverageChunk[], fromIndex: number): string[] {
  const out: string[] = [];
  for (let i = fromIndex; i < chunks.length; i++) out.push(...chunks[i]!.candidates);
  return out;
}

function evaluateChunk(
  chunk: CoverageChunk,
  confDirs: readonly string[],
  started: number
): {
  readonly findings: readonly HealthFinding[];
  readonly timedOut: boolean;
  readonly note?: string;
  readonly error?: string;
} {
  const remainingMs = COVERAGE_BUDGET_MS - Math.round(performance.now() - started);
  if (remainingMs < MIN_CHUNK_BUDGET_MS) return { findings: [], timedOut: true };
  const first = measureSpecs(chunk.candidates, chunk.projects, chunk.specs, remainingMs);
  const elapsed = performance.now() - started;
  if (!shouldWidenChunk(first, chunk.canWiden, elapsed, WIDEN_CUTOFF_MS)) return first;
  const widened = widenChunkFindings(
    first.findings,
    confDirs,
    COVERAGE_BUDGET_MS - Math.round(elapsed)
  );
  return { ...widened, timedOut: false };
}

function evaluateUnmappedCandidates(candidates: readonly string[]): {
  readonly findings: readonly HealthFinding[];
  readonly note?: string;
  readonly error?: string;
} {
  if (candidates.length === 0) return { findings: [] };
  const res = readHealthFindings(candidates);
  if (res.error) return { findings: [], error: res.error };
  return {
    findings: res.findings,
    note: 'No package test target mapped for changed file(s); evaluated against static 0%-coverage health baseline.',
  };
}

function evaluateCandidates(candidates: readonly string[]): ChunkedCrapResult {
  const confDirs = listConformanceDirs();
  const plan = planCoverageChunks(candidates, confDirs, expandTarget, loadSpecDurations());
  const unmapped = evaluateUnmappedCandidates(plan.unmapped);
  const findings: HealthFinding[] = [...unmapped.findings];
  const notes: (string | undefined)[] = [unmapped.note];
  let error = unmapped.error;
  let checkedCount = plan.unmapped.length;
  let unchecked: string[] = [];
  const started = performance.now();

  for (let i = 0; i < plan.chunks.length; i++) {
    const chunk = plan.chunks[i]!;
    const res = evaluateChunk(chunk, confDirs, started);
    if (res.timedOut) {
      unchecked = remainingCandidates(plan.chunks, i);
      notes.push(
        formatTimeoutNote(
          checkedCount,
          candidates.length,
          unchecked,
          Math.round(COVERAGE_BUDGET_MS / 1000)
        )
      );
      break;
    }
    findings.push(...res.findings);
    notes.push(res.note);
    checkedCount += chunk.candidates.length;
    if (res.error) {
      error = combineParseErrors(error, res.error);
      break;
    }
  }

  return buildChunkedCrapResult({ findings, checkedCount, unchecked, notes, error });
}

function runScopedCrap(
  skipCrap: boolean,
  discovered: CandidateDiscovery,
  orphanPaths: readonly string[]
): ChunkedCrapResult {
  if (skipCrap) return { findings: [], skipped: true, note: 'CRAP check skipped (`--skip-crap`).' };
  if (discovered.error) return { findings: [], skipped: false, error: discovered.error };
  const candidates = [...new Set([...discovered.candidates, ...orphanPaths])].sort();
  if (candidates.length === 0) return { findings: [], skipped: true };
  return evaluateCandidates(candidates);
}

function combineCrapResults(
  complexity: HealthParseResult,
  staticHealth: HealthParseResult,
  changed: ReadonlySet<string>,
  scoped: ChunkedCrapResult
): ChunkedCrapResult {
  const privateCrap = filterStaticPrivateCrapFindings(staticHealth.findings, changed);
  const staticFindings = mergeHealthFindings(complexity.findings, privateCrap);
  const error = combineParseErrors(
    combineParseErrors(complexity.error, staticHealth.error),
    scoped.error
  );
  return {
    ...scoped,
    findings: mergeHealthFindings(staticFindings, scoped.findings),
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

function optionalCrapFields(
  crap: ChunkedCrapResult
): Pick<FallowPrReport, 'crapNote' | 'crapError' | 'crapUnchecked'> {
  return {
    ...(crap.note === undefined ? {} : { crapNote: crap.note }),
    ...(crap.error === undefined ? {} : { crapError: crap.error }),
    ...(crap.unchecked === undefined ? {} : { crapUnchecked: crap.unchecked }),
  };
}

function isCleanCrap(crap: ChunkedCrapResult): boolean {
  return crap.findings.length === 0 && crap.error === undefined;
}

function assembleReport(
  base: string,
  audit: { readonly passed: boolean; readonly summary: string },
  dupes: DupesReport,
  baseline: BaselineStalenessReport,
  crap: ChunkedCrapResult,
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

async function main(): Promise<number> {
  const args = parseCliArgs(process.argv.slice(2));
  const started = performance.now();
  const changed = changedCrapPaths(args.base);
  const [audit, dupes, baseline, complexity, staticHealth, discovered] = await Promise.all([
    runAudit(args.base),
    runDupes(),
    runBaselineCheck(),
    runStaticComplexityCheck(),
    runStaticHealthCheck(),
    discoverChangedCandidates(args.base, changed, args.skipCrap),
  ]);
  if (audit.annotations) process.stdout.write(audit.annotations);
  const orphanPaths = staticHealth.error ? [] : orphanStaticCrapPaths(staticHealth.findings);
  const scoped = runScopedCrap(args.skipCrap, discovered, orphanPaths);
  const crap = combineCrapResults(complexity, staticHealth, changed, scoped);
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

process.exitCode = await main();
