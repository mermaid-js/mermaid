import { beforeAll, describe, expect, it } from 'vitest';
import type { Measurer } from '@mermaid-js/core/text';
import type { Theme } from '@mermaid-js/core/theme';
import {
  layoutEventModel,
  eventModelTestContext,
  eventModelTestTheme,
} from '@mermaid-js/diagram-eventmodeling/testing';
import type { EventModelLayout } from '@mermaid-js/diagram-eventmodeling/testing';
import { layoutV12, type LayoutV12 } from '../layout-capture.ts';
import type { CorpusItem } from '../types.ts';
import { eventModelingLayoutCorpus, type EventModelingV12 } from './layout-capture.ts';
import type { EventModelV12Geometry } from './v12.ts';
import { D8653_MODEL_IDS } from './pr8653.ts';
import { parseEventModelForParity } from './v13.ts';

/**
 * The layout against v12's `getState()` and `renderer.ts` (#604) over the gate corpus (v12's
 * geometry read from the capture, `layout-capture.ts`, D863, #1615), where
 * both accept and the lanes agree (model parity lists where they do not: D522). Sources whose
 * model #8653's balanced-data fix changes are not comparable: v12 folded later frames into one
 * greedy data token. v12 measured
 * with the oracle's stub document (every text 0 × 1 px; a data block, which v12 joined with
 * `\n` and not `<br/>`, as one line), and v13 with a measurer of 0 × 0, so every box is
 * `80 + 20` square on both sides and the placement can be compared to the px:
 * - lanes, boxes and relations come in v12's order, each in v12's lane;
 * - lane tops and heights, box tops, widths and heights equal v12's, except that a lane holding
 *   a relation under its row or a self loop may be taller (D659), and everything below it moves
 *   down by as much;
 * - box x equals v12's up to the first box v12 put less than 10 after its lane's previous box
 *   (over it, mostly), where v13 puts it 10 after (D521); a model with no such box has every x,
 *   the lane widths and every relation segment between lanes equal to v12's, except that
 *   relations leaving one side of a box leave from distinct points (keeping v12's target end),
 *   and one whose v12 segment comes within 5 px of another box takes a detour (D743);
 * - a relation within a lane runs from the source's right edge to the target's left (D521), or
 *   under the row when it skips a box of the lane (D659), and a self relation loops (v12 drew
 *   all three through the boxes).
 */
const stub: Measurer = {
  id: 'stub',
  width: () => 0,
  metrics: () => ({ ascent: 0, descent: 0, lineHeight: 0 }),
};
const PAD = 10;
/** D743: a segment this close to a box other than its two takes a detour. */
const GAP = 5;

interface Pt {
  x: number;
  y: number;
}
interface Box extends Pt {
  width: number;
  height: number;
}

/** The segment from `p` to `q` enters `r` grown by `GAP` (Liang–Barsky clipping). */
function nearBox(p: Pt, q: Pt, r: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  const sides: [number, number][] = [
    [p.x - q.x, p.x - (r.x - GAP)],
    [q.x - p.x, r.x + r.width + GAP - p.x],
    [p.y - q.y, p.y - (r.y - GAP)],
    [q.y - p.y, r.y + r.height + GAP - p.y],
  ];
  for (const [d, room] of sides) {
    if (d === 0) {
      if (room < 0) return false;
    } else if (d < 0) t0 = Math.max(t0, room / d);
    else t1 = Math.min(t1, room / d);
  }
  return t1 > t0;
}

/**
 * How D743 may change a relation between lanes: `detour` when v12's segment (at v13's box
 * edges) comes within `GAP` of another box, `spread` when another relation leaves the same side
 * of its source, else `none`.
 */
function d743(v13: EventModelLayout, k: number, v12: number[]): 'detour' | 'spread' | 'none' {
  const r = v13.relations[k] as EventModelLayout['relations'][number];
  const from = { x: v12[0] ?? 0, y: r.points[0]?.y ?? 0 };
  const to = { x: v12[2] ?? 0, y: r.points[r.points.length - 1]?.y ?? 0 };
  if (v13.boxes.some((b, j) => j !== r.source && j !== r.target && nearBox(from, to, b)))
    return 'detour';
  const sameSide = (o: typeof r): boolean => o.source === r.source && o.route === r.route;
  return v13.relations.filter(sameSide).length > 1 ? 'spread' : 'none';
}

let theme: Theme;
let captured: LayoutV12;
let corpus: CorpusItem[];
beforeAll(async () => {
  // `classic` is v12's `default`: the theme v12 was captured in, with its bold names (D909).
  theme = await eventModelTestTheme('classic');
  captured = layoutV12('eventmodeling');
  corpus = await eventModelingLayoutCorpus();
});

/** The first box v12 put less than `PAD` after the previous box of its lane, if any. */
function firstCrowded(v12: EventModelV12Geometry): number | undefined {
  const right = new Map<number, number>();
  for (const [k, b] of v12.boxes.entries()) {
    const before = right.get(b.lane);
    if (before !== undefined && b.x < before + PAD) return k;
    right.set(b.lane, b.x + b.width);
  }
  return undefined;
}

function compare(v12: EventModelV12Geometry, v13: EventModelLayout, ids: string[]): string[] {
  const out: string[] = [];
  const eq = (what: string, a: unknown, b: unknown): void => {
    if (JSON.stringify(a) !== JSON.stringify(b))
      out.push(`${what}: v12 ${JSON.stringify(a)}, v13 ${JSON.stringify(b)}`);
  };
  // D659: a lane with a relation under its row or a self loop may grow; the lanes after it move.
  const grows = new Set<number>();
  for (const r of v13.relations)
    if (r.route === 'under' || r.route === 'self') grows.add(v13.boxes[r.source]?.lane ?? -1);
  const shift: number[] = [];
  let moved = 0;
  for (const [k, lane] of v13.lanes.entries()) {
    shift.push(moved);
    const grown = lane.height - (v12.lanes[k]?.height ?? lane.height);
    if (grown < 0 || (grown > 0 && !grows.has(k)))
      out.push(`lane ${k} is ${lane.height} high, v12 ${v12.lanes[k]?.height}`);
    moved += Math.max(0, grown);
  }
  eq(
    'lanes',
    v12.lanes.map((l) => [l.index, l.y]),
    v13.lanes.map((l, k) => [l.index, l.y - (shift[k] ?? 0)])
  );
  const laneIndex = (k: number): number | undefined => v13.lanes[k]?.index;
  const laneOf = (y: number): number => {
    let k = 0;
    while (k + 1 < v13.lanes.length && (v13.lanes[k + 1]?.y ?? Infinity) <= y) k++;
    return k;
  };
  eq(
    'boxes',
    v12.boxes.map((b) => [b.frame, b.lane, b.y, b.width, b.height]),
    v13.boxes.map((b) => [
      ids[b.frame],
      laneIndex(b.lane),
      b.y - (shift[b.lane] ?? 0),
      b.width,
      b.height,
    ])
  );
  eq(
    'relations',
    v12.relations.map((r) => [r.source, r.target]),
    v13.relations.map((r) => [ids[r.source], ids[r.target]])
  );
  const crowded = firstCrowded(v12);
  const upTo = crowded ?? v12.boxes.length;
  eq(
    'x before the first D521 fix',
    v12.boxes.slice(0, upTo).map((b) => b.x),
    v13.boxes.slice(0, upTo).map((b) => b.x)
  );
  if (crowded !== undefined) {
    const v12x = v12.boxes[crowded]?.x ?? 0;
    const box = v13.boxes[crowded];
    const before = v13.boxes
      .slice(0, crowded)
      .reverse()
      .find((b) => b.lane === box?.lane);
    if (!box || !before || box.x !== before.x + before.width + PAD || box.x <= v12x)
      out.push(`box ${crowded} is not placed ${PAD} after its lane's previous box (D521)`);
  } else {
    eq(
      'lane widths',
      v12.lanes.map((l) => l.width),
      v13.lanes.map((l) => l.width)
    );
    v12.relations.forEach((r, k) => {
      const v = v13.relations[k];
      if (!v) return;
      if (r.sameLane) {
        const lane = v13.boxes[v.source]?.lane;
        const [lo, hi] = [Math.min(v.source, v.target), Math.max(v.source, v.target)];
        const skips = v13.boxes.some((b, j) => j > lo && j < hi && b.lane === lane);
        const route = v.source === v.target ? 'self' : skips ? 'under' : 'along';
        eq(`relation ${k} route`, route, v.route);
      } else {
        const changed = d743(v13, k, r.points);
        const ours = v.points.flatMap((p) => [p.x, p.y - (shift[laneOf(p.y)] ?? 0)]);
        if (changed === 'none') eq(`relation ${k}`, r.points, ours);
        else if (changed === 'spread') eq(`relation ${k} end`, r.points.slice(2), ours.slice(2));
      }
    });
  }
  return out;
}

describe('event modeling layout against mermaid@12', () => {
  it('places lanes, boxes and relations as v12, apart from D521', async () => {
    const failures: string[] = [];
    let compared = 0;
    let fixed = 0;
    let exact = 0;
    let lanesDiffer = 0;
    let modelDiff = 0;
    for (const item of corpus) {
      let model;
      try {
        model = parseEventModelForParity(item.source);
      } catch {
        continue;
      }
      const result = captured.get(item) as EventModelingV12;
      if (!result.accepted) continue;
      if (D8653_MODEL_IDS.has(item.id)) {
        modelDiff++;
        continue;
      }
      const v12 = result.geometry;
      const v13 = layoutEventModel(model, eventModelTestContext(theme, {}, stub));
      if (v12.lanes.map((l) => l.index).join() !== v13.lanes.map((l) => l.index).join()) {
        lanesDiffer++;
        continue;
      }
      compared++;
      if (firstCrowded(v12) === undefined) exact++;
      else fixed++;
      const ids = model.frames.map((f) => f.id);
      const v = compare(v12, v13, ids);
      if (v.length > 0) failures.push(`${item.id}: ${v.slice(0, 3).join('; ')}`);
    }
    process.stdout.write(
      `eventmodeling layout vs v12: ${compared} compared (${exact} exact, ${fixed} with a D521 fix), ${lanesDiffer} with other lanes (D522), ${modelDiff} with a #8653 model\n`
    );
    expect(compared).toBeGreaterThan(300);
    expect(exact).toBeGreaterThan(200);
    expect(fixed).toBeGreaterThan(10);
    expect(lanesDiffer).toBeLessThan(10);
    expect(modelDiff).toBe(D8653_MODEL_IDS.size);
    expect(failures.slice(0, 10)).toEqual([]);
  }, 300_000);
});
