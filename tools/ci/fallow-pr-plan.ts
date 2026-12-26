/**
 * Pure duration-aware chunking for PR CRAP coverage (`fallow-pr-cli.ts`, D896).
 *
 * Groups changed candidate files by package/project target, sorts fastest-first using
 * `tools/ci/test-durations.json`, and packs same-project targets into bounded Vitest chunks.
 * Typical single-package PRs stay in one chunk (zero extra startup overhead), while multi-package
 * PRs measure fast packages first and never lose already-measured CRAP findings to a late timeout.
 */
import { targetForFile, type HealthFinding } from './fallow-pr.ts';

const DEFAULT_SPEC_MS = 250;
export const DEFAULT_CHUNK_TARGET_MS = 25_000;

export interface CoverageChunk {
  readonly candidates: readonly string[];
  readonly specs: readonly string[];
  readonly projects: readonly string[];
  readonly canWiden: boolean;
  readonly estimatedMs: number;
}

export interface ChunkedCoveragePlan {
  readonly chunks: readonly CoverageChunk[];
  readonly unmapped: readonly string[];
}

interface TargetUnit {
  readonly key: string;
  readonly projectsKey: string;
  readonly candidates: string[];
  readonly targets: readonly string[];
  readonly projects: readonly string[];
  readonly canWiden: boolean;
}

interface ExpandedUnit {
  readonly key: string;
  readonly projectsKey: string;
  readonly candidates: readonly string[];
  readonly specs: readonly string[];
  readonly projects: readonly string[];
  readonly canWiden: boolean;
  readonly estimatedMs: number;
}

function estimateSpecsMs(
  specs: readonly string[],
  projectCount: number,
  durations: Readonly<Record<string, number>>
): number {
  let sum = 0;
  for (const spec of specs) sum += durations[spec] ?? DEFAULT_SPEC_MS;
  return sum * Math.max(1, projectCount);
}

function groupTargetUnits(
  candidates: readonly string[],
  conformanceDirs: readonly string[]
): { readonly units: TargetUnit[]; readonly unmapped: string[] } {
  const byKey = new Map<string, TargetUnit>();
  const unmapped: string[] = [];
  for (const file of candidates) {
    const entry = targetForFile(file, conformanceDirs, 'narrow');
    if (entry.targets.length === 0) {
      unmapped.push(file);
      continue;
    }
    const projects = [...entry.projects].sort();
    const targets = [...entry.targets].sort();
    const projectsKey = projects.join(',');
    const key = `${projectsKey}::${targets.join(',')}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.candidates.push(file);
    } else {
      byKey.set(key, {
        key,
        projectsKey,
        candidates: [file],
        targets,
        projects,
        canWiden: entry.canWiden,
      });
    }
  }
  return { units: [...byKey.values()], unmapped: unmapped.sort() };
}

function expandUnit(
  unit: TargetUnit,
  expandTarget: (target: string) => readonly string[],
  durations: Readonly<Record<string, number>>
): ExpandedUnit {
  const specs = [...new Set(unit.targets.flatMap((t) => expandTarget(t)))].sort();
  return {
    key: unit.key,
    projectsKey: unit.projectsKey,
    candidates: [...unit.candidates].sort(),
    specs,
    projects: unit.projects,
    canWiden: unit.canWiden,
    estimatedMs: estimateSpecsMs(specs, unit.projects.length, durations),
  };
}

interface MutableChunk {
  readonly projectsKey: string;
  readonly projects: readonly string[];
  readonly candidates: Set<string>;
  readonly specs: Set<string>;
  canWiden: boolean;
  estimatedMs: number;
}

function freezeChunk(chunk: MutableChunk): CoverageChunk {
  return {
    candidates: [...chunk.candidates].sort(),
    specs: [...chunk.specs].sort(),
    projects: chunk.projects,
    canWiden: chunk.canWiden,
    estimatedMs: chunk.estimatedMs,
  };
}

function appendUnitToChunk(chunk: MutableChunk, unit: ExpandedUnit): void {
  for (const c of unit.candidates) chunk.candidates.add(c);
  for (const s of unit.specs) chunk.specs.add(s);
  if (unit.canWiden) chunk.canWiden = true;
  chunk.estimatedMs += unit.estimatedMs;
}

function packSameProjectUnits(
  units: readonly ExpandedUnit[],
  chunkTargetMs: number
): CoverageChunk[] {
  const sorted = [...units].sort(
    (a, b) => a.estimatedMs - b.estimatedMs || a.key.localeCompare(b.key)
  );
  const openByProjects = new Map<string, MutableChunk>();
  const finished: CoverageChunk[] = [];
  for (const unit of sorted) {
    const open = openByProjects.get(unit.projectsKey);
    if (open && open.estimatedMs + unit.estimatedMs <= chunkTargetMs) {
      appendUnitToChunk(open, unit);
      continue;
    }
    if (open) finished.push(freezeChunk(open));
    openByProjects.set(unit.projectsKey, {
      projectsKey: unit.projectsKey,
      projects: unit.projects,
      candidates: new Set(unit.candidates),
      specs: new Set(unit.specs),
      canWiden: unit.canWiden,
      estimatedMs: unit.estimatedMs,
    });
  }
  for (const open of openByProjects.values()) finished.push(freezeChunk(open));
  return finished.sort(
    (a, b) => a.estimatedMs - b.estimatedMs || a.candidates[0]!.localeCompare(b.candidates[0]!)
  );
}

/**
 * Plans fastest-first, bounded Vitest coverage chunks for `candidates`, separating files that
 * have no mapped package test target into `unmapped`.
 */
export function planCoverageChunks(
  candidates: readonly string[],
  conformanceDirs: readonly string[],
  expandTarget: (target: string) => readonly string[],
  durations: Readonly<Record<string, number>>,
  chunkTargetMs: number = DEFAULT_CHUNK_TARGET_MS
): ChunkedCoveragePlan {
  const { units, unmapped } = groupTargetUnits(candidates, conformanceDirs);
  const expanded = units.map((u) => expandUnit(u, expandTarget, durations));
  return { chunks: packSameProjectUnits(expanded, chunkTargetMs), unmapped };
}

/** Formats the partial/full timeout note naming how many files were checked and which remain. */
export function formatTimeoutNote(
  checkedCount: number,
  totalCount: number,
  unchecked: readonly string[],
  budgetSeconds: number
): string {
  const sample = unchecked
    .slice(0, 5)
    .map((f) => `\`${f}\``)
    .join(', ');
  const more = unchecked.length > 5 ? ` (+${unchecked.length - 5} more)` : '';
  return `Scoped coverage exceeded ${budgetSeconds} s PR budget after checking ${checkedCount}/${totalCount} file(s); unchecked (will be checked nightly): ${sample}${more}.`;
}

export interface ChunkedCrapResult {
  readonly findings: readonly HealthFinding[];
  readonly skipped: boolean;
  readonly unchecked?: readonly string[];
  readonly note?: string;
  readonly error?: string;
}

/** True when a narrow-scope chunk found CRAP issues and still has budget to widen to package scope. */
export function shouldWidenChunk(
  res: {
    readonly findings: readonly HealthFinding[];
    readonly timedOut: boolean;
    readonly error?: string;
  },
  canWiden: boolean,
  elapsedMs: number,
  widenCutoffMs: number
): boolean {
  return (
    !res.timedOut &&
    res.error === undefined &&
    res.findings.length > 0 &&
    canWiden &&
    elapsedMs < widenCutoffMs
  );
}

/** Assembles a normalized `ChunkedCrapResult` with optional fields omitted when empty/undefined. */
export function buildChunkedCrapResult(input: {
  readonly findings: readonly HealthFinding[];
  readonly checkedCount: number;
  readonly unchecked: readonly string[];
  readonly notes: readonly (string | undefined)[];
  readonly error?: string | undefined;
}): ChunkedCrapResult {
  const keptNotes = input.notes.filter((n): n is string => n !== undefined && n.length > 0);
  const note = keptNotes.length > 0 ? keptNotes.join(' ') : undefined;
  return {
    findings: input.findings,
    skipped: input.checkedCount === 0 && input.findings.length === 0 && input.error === undefined,
    ...(input.unchecked.length > 0 ? { unchecked: input.unchecked } : {}),
    ...(note === undefined ? {} : { note }),
    ...(input.error === undefined ? {} : { error: input.error }),
  };
}
