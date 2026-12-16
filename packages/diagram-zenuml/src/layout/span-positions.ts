// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
/**
 * ZenUML Core's participant gap solver (MIT, see THIRD_PARTY_NOTICES).
 * Minimize the total width, then spread remaining room evenly between gaps
 * that can grow without lengthening a critical span.
 */
export interface SpanConstraint {
  readonly from: number;
  readonly to: number;
  readonly length: number;
}

interface Gap {
  position: number;
  velocity: number;
}

interface PathEntry extends Gap {
  readonly predecessor?: number;
}

/** Evaluate the longest path and find when a faster candidate overtakes it. */
function pathAt(
  gaps: readonly Gap[],
  incoming: readonly (readonly SpanConstraint[])[]
): { readonly path: readonly PathEntry[]; readonly nextChange: number } {
  const path: PathEntry[] = [{ position: 0, velocity: 0 }];
  let nextChange = Infinity;
  for (let to = 1; to < incoming.length; to++) {
    const before = path[to - 1]!;
    const gap = gaps[to - 1]!;
    let best: PathEntry = {
      position: before.position + gap.position,
      velocity: before.velocity + gap.velocity,
    };
    for (const edge of incoming[to]!) {
      const entry = path[edge.from]!;
      const candidate = {
        position: entry.position + edge.length,
        velocity: entry.velocity,
        predecessor: edge.from,
      };
      const difference = best.position - candidate.position;
      if (
        difference < -EPSILON ||
        (Math.abs(difference) <= EPSILON && best.velocity < candidate.velocity)
      ) {
        if (best.velocity > candidate.velocity) {
          nextChange = Math.min(nextChange, -difference / (best.velocity - candidate.velocity));
        }
        best = candidate;
      } else if (candidate.velocity > best.velocity) {
        nextChange = Math.min(nextChange, difference / (candidate.velocity - best.velocity));
      }
    }
    path.push(best);
  }
  return { path, nextChange };
}

const EPSILON = Math.sqrt(Number.EPSILON);

function freezeCriticalGaps(path: readonly PathEntry[], gaps: Gap[]): void {
  for (let at = path.length - 1; at > 0; ) {
    const preceding = path[at]!.predecessor;
    if (preceding !== undefined) {
      at = preceding;
    } else {
      gaps[--at]!.velocity = 0;
    }
  }
}

function advanceGaps(gaps: Gap[], nextChange: number): boolean {
  let advanced = false;
  for (const gap of gaps) {
    const next = gap.position + gap.velocity * nextChange;
    if (next > gap.position) {
      advanced = true;
      gap.position = next;
    }
  }
  return advanced;
}

/** Positions relative to the first participant's center. */
export function solveSpanPositions(
  count: number,
  constraints: readonly SpanConstraint[],
  spend?: (steps: number) => void
): number[] {
  if (count === 0) return [];
  const gaps = Array.from({ length: count - 1 }, () => ({ position: 0, velocity: 1 }));
  const incoming: SpanConstraint[][] = Array.from({ length: count }, () => []);
  for (const edge of constraints) incoming[edge.to]!.push(edge);
  for (const edges of incoming) edges.sort((a, b) => a.from - b.from);
  // Each growth phase either freezes a gap or reaches a change in its critical path.
  for (;;) {
    spend?.(count + constraints.length);
    const { path, nextChange } = pathAt(gaps, incoming);
    if (!Number.isFinite(nextChange)) return path.map((entry) => entry.position);
    if (path.at(-1)!.velocity > 0) {
      freezeCriticalGaps(path, gaps);
    } else {
      if (!advanceGaps(gaps, nextChange)) return path.map((entry) => entry.position);
    }
  }
}
