// cspell:ignore dynamorio
/**
 * The gates of `@mermaid-js/layout-tala` (#1480, D787), by D772's rule: the size cap is the
 * measured size plus 10%, the speed cap is the measured instruction ratio against `layered`
 * plus 25%, and the adapter's share of a layout gets the same 25%. The measurements and the
 * caps are in D787. The size gate also runs in `pnpm check` (`layout-tala.spec.ts`); the
 * instruction gates run in CI's Bench gates job via `perf` or DynamoRIO (D856).
 */
import type { GateMode, GateOutcome, GateResult } from './gates.ts';
import type { TalaSize } from './layout-tala.ts';
import type { TalaInstructions } from './tala-instructions.ts';
import { round } from './stats.ts';

export const TALA_LIMITS: {
  readonly gzipBytes: number;
  readonly instructionRatio: number | null;
  readonly adapterShare: number | null;
} = {
  /** The package's entry and engine together, gzip bytes: 224,765 measured (D787), plus 10%. */
  gzipBytes: 247_242,
  /** TALA's instructions over `layered`'s on the TALA corpus: D787's ratio plus 25%. */
  instructionRatio: null,
  /** The in and out passes' share of a whole TALA layout, largest corpus graph: plus 25%. */
  adapterShare: null,
};

/** The size gate: entry and engine gzip bytes against the cap. */
export function talaSizeGate(size: TalaSize, mode: GateMode): GateResult {
  const total = size.entry.gzip + size.engine.gzip;
  return {
    id: 'tala-size',
    title: '@mermaid-js/layout-tala, entry + engine (gzip)',
    requirement: 'D787',
    level: 'must',
    status: total <= TALA_LIMITS.gzipBytes && size.foreign.length === 0 ? 'pass' : 'fail',
    enforced: mode === 'enforce',
    actual: total,
    limit: TALA_LIMITS.gzipBytes,
    detail: `${total} B (entry ${size.entry.gzip} B, engine ${size.engine.gzip} B; limit ${TALA_LIMITS.gzipBytes} B)`,
  };
}

const NO_PERF = 'no `perf` or DynamoRIO that can count instructions here';
/** Paths whose changes can affect `layout: tala` instruction counts or how they are measured. */
export const TALA_AFFECTING_PREFIXES = [
  'packages/layout-tala/',
  'packages/core/src/layout/',
  'packages/bench/',
] as const;
/** Detail shown on the report-only D787 speed rows when a PR does not touch TALA-affecting code. */
export const TALA_SKIP_UNRELATED =
  'skipped on this PR: no changes under packages/layout-tala, packages/core/src/layout, or packages/bench (runs on TALA PRs and develop pushes)';

export interface TalaInstructionScopeOptions {
  /** `GITHUB_EVENT_NAME` (`'pull_request'`, `'push'`, etc., or `undefined` locally). */
  readonly event?: string | undefined;
  /** Repo-relative changed paths since base, or `undefined` when git could not list them. */
  readonly changedFiles?: readonly string[] | undefined;
  /** `BENCH_TALA_INSTRUCTIONS` override (`'1'` or `'true'` forces counting). */
  readonly forceEnv?: string | undefined;
}

/**
 * Whether to run the multi-minute `countTalaInstructions` pass (D787, D856). Runs on non-PR
 * runs (pushes to develop, merge_group, workflow_dispatch, local), when forced via
 * `BENCH_TALA_INSTRUCTIONS`, when changed files are unknown, or when a PR touches TALA, core
 * layout, or bench code.
 */
export function shouldCountTalaInstructions(options: TalaInstructionScopeOptions): boolean {
  if (options.forceEnv === '1' || options.forceEnv === 'true') return true;
  if (options.event !== 'pull_request') return true;
  if (options.changedFiles === undefined || options.changedFiles.length === 0) return true;
  return options.changedFiles.some((file) =>
    TALA_AFFECTING_PREFIXES.some((prefix) => file.startsWith(prefix))
  );
}
/**
 * Seen on CI's runner (#1480): `perf` runs, but counts the same few instructions (66) for one
 * pass and for twenty, so every difference is 0. The render counts of `pr` show 0 M there too.
 */
const NO_COUNTS =
  "`perf` counted no instructions in the child processes (the same count for one pass and for many): this runner's counters do not follow the process, so the speed is not measured";

const skipped = (
  id: GateResult['id'],
  title: string,
  limit: number | null,
  detail = NO_PERF
): GateResult => ({
  id,
  title,
  requirement: 'D787',
  level: 'must',
  status: 'skip',
  enforced: false,
  actual: null,
  limit: limit ?? 0,
  detail,
});

/** A measured value against a limit; with no limit set yet, measured and reported only. */
function against(
  value: number,
  limit: number | null,
  mode: GateMode
): Pick<GateResult, 'status' | 'enforced' | 'limit'> {
  if (limit === null) return { status: 'skip', enforced: false, limit: 0 };
  return { status: value <= limit ? 'pass' : 'fail', enforced: mode === 'enforce', limit };
}

/** The speed gates: TALA's instruction ratio against `layered`, and the adapter's share. */
export function talaSpeedGates(
  counts: TalaInstructions | undefined,
  mode: GateMode,
  skipDetail?: string
): GateResult[] {
  const ratioTitle = 'layout: tala against layered, instructions on the TALA corpus';
  const shareTitle = "layout: tala, the adapter's in and out passes, share of a layout";
  if (
    counts === undefined ||
    !(counts.layered > 0 && counts.tala > 0 && counts.adapter.whole > 0)
  ) {
    const detail = counts === undefined ? (skipDetail ?? NO_PERF) : NO_COUNTS;
    return [
      skipped('tala-speed', ratioTitle, TALA_LIMITS.instructionRatio, detail),
      skipped('tala-adapter', shareTitle, TALA_LIMITS.adapterShare, detail),
    ];
  }
  const { ratio, adapter } = counts;
  return [
    {
      id: 'tala-speed',
      title: ratioTitle,
      requirement: 'D787',
      level: 'must',
      ...against(ratio, TALA_LIMITS.instructionRatio, mode),
      actual: round(ratio, 1),
      detail: `×${round(ratio, 1)} over ${counts.graphs} graphs (tala ${round(counts.tala / 1e6, 1)} M, layered ${round(counts.layered / 1e6, 2)} M instructions; limit ×${TALA_LIMITS.instructionRatio ?? 'not set'})`,
    },
    {
      id: 'tala-adapter',
      title: shareTitle,
      requirement: 'D787',
      level: 'must',
      ...against(adapter.share, TALA_LIMITS.adapterShare, mode),
      actual: round(adapter.share, 5),
      detail: `${round(adapter.share * 100, 3)} % on ${adapter.id} (${adapter.size} nodes, groups and edges; ${round(adapter.inOut / 1e6, 2)} M of ${round(adapter.whole / 1e6, 1)} M instructions; limit ${TALA_LIMITS.adapterShare === null ? 'not set' : `${round(TALA_LIMITS.adapterShare * 100, 3)} %`})`,
    },
  ];
}

/** `outcome` with the TALA gates added, and its exit code recomputed. */
export function withTalaGates(outcome: GateOutcome, gates: readonly GateResult[]): GateOutcome {
  const all = [...outcome.gates, ...gates];
  return {
    ...outcome,
    gates: all,
    exitCode: all.some((g) => g.enforced && g.status === 'fail') ? 1 : 0,
  };
}
