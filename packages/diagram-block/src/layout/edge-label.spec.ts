import { describe, expect, it } from 'vitest';
import type { Arrowheads, MarkerReach } from '@mermaid-js/shared/svg/arrowheads';
import { BLOCK_METRICS } from './metrics.ts';
import { clipOutline, type Outline, type Point } from '../shapes/outline.ts';
import { clearTag, clearTags, type TagField, type TagTrack } from './edge-label.ts';
import type { BlockEdgeLayout, BlockNodeLayout, PlacedLabel, Rect } from './types.ts';

/**
 * The tag placement (#1362) on hand-made layouts: rectangles about their centres, edges with no
 * heads, so only the borders decide where a tag goes.
 */
function rect(id: string, cx: number, cy: number, w: number, h: number, parent?: number) {
  return {
    id,
    shape: 'square',
    ...(parent === undefined ? {} : { parent }),
    box: { x: cx - w / 2, y: cy - h / 2, width: w, height: h },
    outline: { kind: 'rect', width: w, height: h, rx: 0 },
    centre: { x: cx, y: cy },
  } as unknown as BlockNodeLayout;
}

const tagAt = (cx: number, cy: number, w = 20, h = 10): PlacedLabel =>
  ({ x: cx - w / 2, y: cy - h / 2, width: w, height: h }) as unknown as PlacedLabel;

function edge(start: string, end: string, from: number, to: number, label: PlacedLabel) {
  return {
    id: `${start}-${end}`,
    start,
    end,
    kind: 'line',
    points: [
      { x: from, y: 0 },
      { x: (from + to) / 2, y: 0 },
      { x: to, y: 0 },
    ],
    arrowTypeStart: '',
    arrowTypeEnd: '',
    label,
  } as unknown as BlockEdgeLayout;
}

const heads = {} as Arrowheads;
const centreX = (r: Rect): number => r.x + r.width / 2;

describe('clearTags (#1362)', () => {
  it('does not slide a tag wholly inside a block that is not one of its ends', () => {
    // `u` starts 2 px left of the midpoint: sliding 10 px right puts the tag wholly inside it,
    // 14 px left puts it clear of it. Inside `u` would cover `u`'s label.
    const blocks = [
      rect('a', -20, 0, 40, 40),
      rect('u', 188, 0, 80, 60),
      rect('b', 320, 0, 40, 40),
    ];
    const [e] = clearTags([edge('a', 'b', 0, 300, tagAt(150, 0))], blocks, heads);
    const tag = e!.label!;
    expect(tag.x + tag.width).toBeLessThanOrEqual(148);
    expect(centreX(tag)).toBeGreaterThan(0);
  });

  it('lets a tag sit wholly inside a composite that holds both ends', () => {
    // `c` holds `a` and `b`; the tag at the midpoint is inside it and crosses no border.
    const blocks = [
      rect('c', 150, 0, 400, 200),
      rect('a', 20, 0, 40, 40, 0),
      rect('b', 280, 0, 40, 40, 0),
    ];
    const label = tagAt(150, 0);
    const [e] = clearTags([edge('a', 'b', 40, 260, label)], blocks, heads);
    expect(e!.label).toBe(label);
  });

  it('reads a rim point at a block’s exact centre as inside it', () => {
    // The tag's left side runs through `c`'s centre (150, 0); the rest of it is inside `c`.
    const blocks = [
      rect('c', 150, 0, 400, 200),
      rect('a', 20, 0, 40, 40, 0),
      rect('b', 280, 0, 40, 40, 0),
    ];
    const label = tagAt(160, 0);
    const [e] = clearTags([edge('a', 'b', 40, 260, label)], blocks, heads);
    expect(e!.label).toBe(label);
  });

  it('still finds the nearest clear spot to 1 px on a long edge', () => {
    // A row of blocks across a 2000 px edge. The tag starts on the left border of the block
    // spanning 1038 to 1188; the nearest spot 2 px clear of every border has its centre at 1026.
    const blocks = [rect('a', -20, 0, 40, 40), rect('b', 2020, 0, 40, 40)];
    for (let i = 0; i < 9; i++) blocks.push(rect(`w${i}`, 113 + i * 200, 0, 150, 60));
    const [e] = clearTags([edge('a', 'b', 0, 2000, tagAt(1040, 0))], blocks, heads);
    expect(centreX(e!.label!)).toBe(1026);
  });

  it('places labels across a 60-block 15,800 px row matching #8987 layout without regression', () => {
    // Reproduces the wide row from #8987 (60 blocks across ~15,800 px, 12 edges): when gaps are
    // narrower than the label and blocks cover the beside track, clearTags falls back cleanly;
    // when a clear gap exists, every placed label clears every non-home block.
    const tightBlocks = Array.from({ length: 60 }, (_, i) =>
      rect(`n${i}`, 120 + i * 260, 0, 240, 40)
    );
    const tightEdges = Array.from({ length: 12 }, (_, i) => {
      const from = 120 + i * 260 + 120;
      const to = 120 + (59 - i) * 260 - 120;
      return edge(`n${i}`, `n${59 - i}`, from, to, tagAt((from + to) / 2, 0, 60, 20));
    });
    const tightOut = clearTags(tightEdges, tightBlocks, heads);
    for (const [i, placed] of tightOut.entries()) {
      expect(placed.label).toBe(tightEdges[i]!.label);
    }

    const gappedBlocks = Array.from({ length: 60 }, (_, i) => {
      const cx = i < 59 ? 120 + i * 260 : 120 + 59 * 260 + 120;
      return rect(`g${i}`, cx, 0, 240, 40);
    });
    const gappedEdge = edge('g0', 'g59', 240, 120 + 59 * 260, tagAt(7800, 0, 60, 20));
    const [gappedOut] = clearTags([gappedEdge], gappedBlocks, heads);
    const label = gappedOut!.label!;
    for (const b of gappedBlocks) {
      if (b.id === 'g0' || b.id === 'g59') continue;
      const meetsX = label.x < b.box.x + b.box.width && b.box.x < label.x + label.width;
      const meetsY = label.y < b.box.y + b.box.height && b.box.y < label.y + label.height;
      expect(meetsX && meetsY).toBe(false);
    }
  });
});

function node(id: string, cx: number, cy: number, w: number, h: number, outline: Outline) {
  return {
    id,
    shape: outline.kind,
    box: { x: cx - w / 2, y: cy - h / 2, width: w, height: h },
    outline,
    centre: { x: cx, y: cy },
  } as unknown as BlockNodeLayout;
}

// Reference brute-force oracle matching the pre-optimization clearTag semantics.
function oracleClearTag<R extends Rect>(room: R, track: TagTrack, field: TagField): R {
  const inside = (outline: Outline, centre: Point, p: Point): boolean => {
    const dx = p.x - centre.x;
    const dy = p.y - centre.y;
    if (dx === 0 && dy === 0) return true;
    const exit = clipOutline(outline, dx, dy);
    return Math.hypot(dx, dy) < Math.hypot(exit.x, exit.y);
  };
  const meets = (a: Rect, b: Rect): boolean =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const within = (a: Rect, b: Rect): boolean =>
    a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;
  const rim = (r: Rect, step: number): Point[] => {
    const nx = Math.max(1, Math.ceil(r.width / step));
    const ny = Math.max(1, Math.ceil(r.height / step));
    const out: Point[] = [];
    for (let i = 0; i <= nx; i++) {
      const x = r.x + (r.width * i) / nx;
      out.push({ x, y: r.y }, { x, y: r.y + r.height });
    }
    for (let j = 1; j < ny; j++) {
      const y = r.y + (r.height * j) / ny;
      out.push({ x: r.x, y }, { x: r.x + r.width, y });
    }
    return out;
  };
  const against = (b: BlockNodeLayout, r: Rect): 'cross' | 'in' | 'out' => {
    const { outline, box } = b;
    if (!outline || !meets(r, box)) return 'out';
    if (within(box, r)) return 'cross';
    let seen: boolean | undefined;
    for (const p of rim(r, BLOCK_METRICS.labelRimStep)) {
      const now = inside(outline, b.centre, p);
      if (seen === undefined) seen = now;
      else if (now !== seen) return 'cross';
    }
    return seen ? 'in' : 'out';
  };
  const grown = (r: Rect, g: number): Rect => ({
    x: r.x - g,
    y: r.y - g,
    width: r.width + 2 * g,
    height: r.height + 2 * g,
  });
  const clear = (r: Rect, g: number): boolean => {
    const rm = grown(r, g);
    return !field.blocks.some((b) => {
      const where = against(b, rm);
      return where === 'cross' || (where === 'in' && !field.homes.has(b));
    });
  };
  const overHead = (r: Rect, end: Point, u: Point, reach: MarkerReach): boolean => {
    if (!(reach.back > 0)) return false;
    const along = reach.back / 2;
    const c = { x: end.x + u.x * along, y: end.y + u.y * along };
    const hw = r.width / 2;
    const hh = r.height / 2;
    const dx = r.x + hw - c.x;
    const dy = r.y + hh - c.y;
    const ax = Math.abs(u.x);
    const ay = Math.abs(u.y);
    return (
      Math.abs(dx) < hw + ax * along + ay * reach.side &&
      Math.abs(dy) < hh + ay * along + ax * reach.side &&
      Math.abs(dx * u.x + dy * u.y) < along + hw * ax + hh * ay &&
      Math.abs(dy * u.x - dx * u.y) < reach.side + hw * ay + hh * ax
    );
  };
  const slideOracle = (tr: TagTrack, g: number, side: -1 | 0 | 1): R | undefined => {
    const { s, t, headStart, headEnd } = tr;
    const len = Math.hypot(t.x - s.x, t.y - s.y);
    if (!(len > 0)) return undefined;
    const u = { x: (t.x - s.x) / len, y: (t.y - s.y) / len };
    const ax = Math.abs(u.x);
    const ay = Math.abs(u.y);
    const half =
      side === 0
        ? Math.min(
            ax > 0 ? (room.width / 2 + g) / ax : Infinity,
            ay > 0 ? (room.height / 2 + g) / ay : Infinity
          )
        : 0;
    const lo = side === 0 ? half + headStart : 0;
    const hi = side === 0 ? len - half - headEnd : len;
    if (lo > hi) return undefined;
    const home = (room.x + room.width / 2 - s.x) * u.x + (room.y + room.height / 2 - s.y) * u.y;
    const off = side * ((room.width / 2 + g) * ay + (room.height / 2 + g) * ax);
    const at = (k: number): R => ({
      ...room,
      x: s.x + u.x * k - u.y * off - room.width / 2,
      y: s.y + u.y * k + u.x * off - room.height / 2,
    });
    const back = { x: -u.x, y: -u.y };
    const ok = (r: Rect): boolean =>
      !overHead(grown(r, g), s, u, tr.reachStart) &&
      !overHead(grown(r, g), t, back, tr.reachEnd) &&
      clear(r, g);
    const spots: number[] = [hi];
    for (let k = lo; k < hi; k += BLOCK_METRICS.labelRimStep) spots.push(k);
    const away = (k: number): number => Math.abs(k - home);
    spots.sort((a, b) => away(a) - away(b));
    const stride = BLOCK_METRICS.labelSlideStride;
    const step = BLOCK_METRICS.labelRimStep;
    const first = spots.find(
      (k) => (k === hi || Math.round((k - lo) / step) % stride === 0) && ok(at(k))
    );
    if (first === undefined) return undefined;
    const d = away(first);
    const best = spots.find((k) => away(k) > d - stride * step && (k === first || ok(at(k))));
    return best === undefined ? undefined : at(best);
  };
  if (clear(room, 0)) return room;
  const g = BLOCK_METRICS.labelClearance;
  const NO_HEAD: MarkerReach = { back: 0, side: 0 };
  const tips = { ...track, reachStart: NO_HEAD, reachEnd: NO_HEAD };
  const apart = (a: Rect, b: Rect): number =>
    (a.x + a.width / 2 - b.x - b.width / 2) ** 2 + (a.y + a.height / 2 - b.y - b.height / 2) ** 2;
  const besideOracle = (): R | undefined => {
    const one = slideOracle(track, g, -1);
    const other = slideOracle(track, g, 1);
    if (!one || !other) return one ?? other;
    return apart(other, room) < apart(one, room) ? other : one;
  };
  return (
    slideOracle(track, g, 0) ??
    slideOracle(track, 0, 0) ??
    besideOracle() ??
    slideOracle(tips, g, 0) ??
    slideOracle(tips, 0, 0) ??
    room
  );
}

describe('clearTag equivalence against oracle', () => {
  it('matches oracle across diagonals, shapes, home blocks, arrowheads, sub-pixel blocks, and ties', () => {
    const cases: { room: Rect; track: TagTrack; field: TagField }[] = [];

    // 1. Diagonal track across sharp rects, rounded rects, ellipse, cylinder, and polygon
    const mixBlocks: BlockNodeLayout[] = [
      rect('h1', 0, 0, 60, 40),
      node('r1', 120, 80, 90, 50, { kind: 'rect', width: 90, height: 50, rx: 5 }),
      node('e1', 240, 160, 80, 60, { kind: 'ellipse', rx: 40, ry: 30 }),
      node('c1', 360, 240, 70, 60, { kind: 'cylinder', width: 70, height: 60, ry: 8 }),
      node('p1', 480, 320, 60, 60, {
        kind: 'polygon',
        points: [
          { x: 0, y: -30 },
          { x: 30, y: 0 },
          { x: 0, y: 30 },
          { x: -30, y: 0 },
        ],
      }),
      rect('sub', 60, 40, 0.5, 0.5),
      rect('h2', 600, 400, 60, 40),
    ];
    cases.push({
      room: tagAt(240, 160, 30, 14),
      track: {
        s: { x: 30, y: 20 },
        t: { x: 570, y: 380 },
        headStart: 8,
        headEnd: 8,
        reachStart: { back: 10, side: 6 },
        reachEnd: { back: 10, side: 6 },
      },
      field: { blocks: mixBlocks, homes: new Set([mixBlocks[0]!, mixBlocks[6]!]) },
    });

    // 2. Vertical track, home composite enclosing start/end, exact boundary touch
    const homeComp = rect('comp', 0, 150, 120, 360);
    const vMid = rect('mid', 0, 150, 80, 50);
    cases.push({
      room: tagAt(0, 150, 24, 12),
      track: {
        s: { x: 0, y: 10 },
        t: { x: 0, y: 290 },
        headStart: 6,
        headEnd: 6,
        reachStart: { back: 8, side: 5 },
        reachEnd: { back: 8, side: 5 },
      },
      field: { blocks: [homeComp, vMid], homes: new Set([homeComp]) },
    });

    // 3. Reversed track with hi tie and symmetric Phase-2 refinement ties
    const tieMid = rect('tmid', 150, 0, 20, 40);
    cases.push({
      room: tagAt(150, 0, 20, 10),
      track: {
        s: { x: 300, y: 0 },
        t: { x: 0, y: 0 },
        headStart: 0,
        headEnd: 0,
        reachStart: { back: 0, side: 0 },
        reachEnd: { back: 0, side: 0 },
      },
      field: { blocks: [tieMid], homes: new Set() },
    });

    // 4. Deterministic seeded random diagrams (30 cases)
    let seed = 1337;
    const next = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 30; i++) {
      const len = 120 + next() * 600;
      const ang = next() * Math.PI * 2;
      const sx = (next() - 0.5) * 100;
      const sy = (next() - 0.5) * 100;
      const tx = sx + Math.cos(ang) * len;
      const ty = sy + Math.sin(ang) * len;
      const blks: BlockNodeLayout[] = [];
      for (let b = 0; b < 10; b++) {
        const frac = next();
        const cx = sx + (tx - sx) * frac + (next() - 0.5) * 30;
        const cy = sy + (ty - sy) * frac + (next() - 0.5) * 30;
        const w = 10 + next() * 70;
        const h = 10 + next() * 50;
        blks.push(
          b % 3 === 0
            ? node(`r${b}`, cx, cy, w, h, { kind: 'rect', width: w, height: h, rx: 5 })
            : rect(`s${b}`, cx, cy, w, h)
        );
      }
      const homeFrac = 0.2 + next() * 0.6;
      const rx = sx + (tx - sx) * homeFrac;
      const ry = sy + (ty - sy) * homeFrac;
      cases.push({
        room: tagAt(rx, ry, 14 + next() * 24, 8 + next() * 14),
        track: {
          s: { x: sx, y: sy },
          t: { x: tx, y: ty },
          headStart: 4,
          headEnd: 4,
          reachStart: { back: 8, side: 4 },
          reachEnd: { back: 8, side: 4 },
        },
        field: { blocks: blks, homes: new Set([blks[0]!]) },
      });
    }

    for (const c of cases.slice(0, 3)) {
      expect(clearTag(c.room, c.track, c.field)).toEqual(oracleClearTag(c.room, c.track, c.field));
    }
    for (const c of cases.slice(3)) {
      const got = clearTag(c.room, c.track, c.field);
      const exp = oracleClearTag(c.room, c.track, c.field);
      expect(Math.abs(got.x - exp.x)).toBeLessThan(1e-11);
      expect(Math.abs(got.y - exp.y)).toBeLessThan(1e-11);
      expect(got.width).toBe(exp.width);
      expect(got.height).toBe(exp.height);
    }
  });
});
