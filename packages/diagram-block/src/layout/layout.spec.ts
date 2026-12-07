import { beforeAll, describe, expect, it } from 'vitest';
import type { Theme } from '@mermaid-js/core/theme';
import { gridPosition, placeGrid, sizeGrid, type GridNode } from './grid.ts';
import { blockLayoutViolations } from './invariants.ts';
import { layoutBlock } from './layout.ts';
import { FIXTURES, fixture, gridMeasurer } from './mmd.fixtures.ts';
import type { BlockLayout, BlockNodeLayout } from './types.ts';
import { blockTestContext, blockTestTheme, parsedBlock } from '../test-context.ts';
import { arrowheads, markerTrim } from '@mermaid-js/shared/svg/arrowheads';
import { clipOutline, outlineDistance, type Point } from '../shapes/outline.ts';

/**
 * The block layout (spec #521 T3) through `layoutBlock`, with the grid measurer (10 px a
 * character, lines 1.25 em) in redux-color, core's default theme: 14 px text, so a line is
 * 17.5 high, and node padding 16 across and 12 down per side. A one-letter square is then
 * `12 + 2·16 = 44` by `17.5 + 2·12 = 41.5`.
 */
let theme: Theme;
beforeAll(async () => {
  theme = await blockTestTheme();
});

function lay(src: string, section: Readonly<Record<string, unknown>> = {}): BlockLayout {
  const { model, diagnostics } = parsedBlock(src);
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return layoutBlock(model, blockTestContext(theme, section, gridMeasurer));
}

const byId = (l: BlockLayout, id: string): BlockNodeLayout => l.blocks.find((b) => b.id === id)!;
const right = (r: { x: number; width: number }): number => r.x + r.width;

describe('v12 layout.spec.ts, ported', () => {
  it('should calculate position correctly', () => {
    expect(gridPosition(2, 0)).toEqual({ px: 0, py: 0 });
    expect(gridPosition(2, 1)).toEqual({ px: 1, py: 0 });
    expect(gridPosition(2, 2)).toEqual({ px: 0, py: 1 });
    expect(gridPosition(2, 3)).toEqual({ px: 1, py: 1 });
    expect(gridPosition(2, 4)).toEqual({ px: 0, py: 2 });
    expect(gridPosition(1, 3)).toEqual({ px: 0, py: 3 });
  });

  it('should read block.padding at call time', () => {
    const root = (): GridNode => {
      const leaf = (): GridNode => ({
        space: false,
        span: 1,
        band: 0,
        children: [],
        w: 100,
        h: 50,
        x: 0,
        y: 0,
      });
      return {
        space: false,
        span: 1,
        columns: 2,
        band: 0,
        children: [leaf(), leaf()],
        w: 0,
        h: 0,
        x: 0,
        y: 0,
      };
    };
    // padding 4: 2·(100 + 4) + 4; padding 20: 2·(100 + 20) + 20.
    for (const [padding, width] of [
      [4, 212],
      [20, 260],
    ] as const) {
      const r = root();
      sizeGrid(r, padding, 16);
      placeGrid(r, padding);
      expect(r.w).toBe(width);
      expect(r.children.map((c) => c.x)).toEqual([50, 50 + 100 + padding]);
    }
    // Through the config.
    expect(lay('block\na b', { padding: 4 }).blocks[1]!.cell.x).toBe(44 + 4);
    expect(lay('block\na b', { padding: 20 }).blocks[1]!.cell.x).toBe(44 + 20);
  });
});

describe('sizes', () => {
  it('measures each leaf in the font it is drawn in, never wrapped, plus its padding', () => {
    const l = lay('block\na bbbbbbbbbb');
    // Every cell is the widest: 100 + 2·16.
    expect(l.blocks.map((b) => b.cell)).toEqual([
      { x: 0, y: -20.75, width: 132, height: 41.5 },
      { x: 140, y: -20.75, width: 132, height: 41.5 },
    ]);
    const big = lay('block\nclassDef big font-size:28px\na\nclass a big');
    // 28 px text: a 35 px line, 12 + 32 wide (one letter, 10 px at any size).
    expect(big.blocks[0]!.cell.height).toBe(35 + 24);
    expect(big.blocks[0]!.label!.font.size).toBe(28);
    const long = lay(`block\na["${'word '.repeat(40).trim()}"]`);
    expect(long.blocks[0]!.label!.text.lines).toHaveLength(1);
  });

  it('takes the shape padding from the theme, over block.padding in the classic themes', async () => {
    const { model, resolved } = parsedBlock('---\nconfig:\n  theme: default\n---\nblock\na');
    const classic = await blockTestTheme(resolved);
    const at = (padding: number) =>
      layoutBlock(model, blockTestContext(classic, { padding }, gridMeasurer)).blocks[0]!.cell;
    // classic: 16 px text (a 20 px line); nodePaddingX is 2 · padding, nodePaddingY padding.
    expect(at(8)).toMatchObject({ width: 12 + 2 * 16, height: 20 + 2 * 8 });
    expect(at(4)).toMatchObject({ width: 12 + 2 * 8, height: 20 + 2 * 4 });
  });

  it('spans: a span of w is w · maxW + (w − 1) · padding', () => {
    const l = lay('block\ncolumns 3\na b:2 c d e');
    expect(byId(l, 'b').cell.width).toBe(2 * 44 + 8);
    expect(byId(l, 'c').cell.y).toBeGreaterThan(byId(l, 'a').cell.y);
  });

  it('spaces take cells and draw nothing', () => {
    const l = lay('block\ncolumns 3\na space b');
    const space = l.blocks[1]!;
    expect(space.shape).toBe('space');
    expect(space.outline).toBeUndefined();
    expect(space.label).toBeUndefined();
    expect(byId(l, 'b').cell.x).toBe(2 * (44 + 8));
  });

  it('a block wider than the rest of its row overflows the grid, and the next starts a row', () => {
    const l = lay('block\ncolumns 2\na b:2 c');
    expect(byId(l, 'b').cell).toMatchObject({ x: 52, width: 96 });
    expect(byId(l, 'c').cell).toMatchObject({ x: 0, y: -45.5 + 41.5 + 8 });
  });

  it('stretches the fill shapes to their cell, centres circle, double circle and diamond', () => {
    const l = lay('block\ncolumns 1\nwide["wwwwwwwwwwwwwwwwwwww"]\nc(("c"))\nr("r")\nd{"d"}');
    const c = byId(l, 'c');
    expect(c.cell.width).toBe(232);
    expect(c.box).toEqual({ x: 116 - 22, y: c.cell.y, width: 44, height: 44 });
    expect(byId(l, 'r').box).toEqual(byId(l, 'r').cell);
    expect(byId(l, 'r').outline).toMatchObject({ kind: 'rect', rx: 5 });
    expect(byId(l, 'd').box.width).toBeLessThan(232);
  });

  it('stretches a block arrow only when it spans', () => {
    const l = lay('block\ncolumns 3\nw["wwwwwwwwww"] x y\nn<["n"]>(right) s<["s"]>(right):2');
    const n = byId(l, 'n');
    const s = byId(l, 's');
    // A right arrow's tip is the right end of its width: the cell's when it spans.
    expect(n.cell.width).toBe(132);
    expect(right(n.box)).toBeLessThan(right(n.cell));
    expect(right(s.box)).toBe(right(s.cell));
  });

  it('gives a labelled composite a label band above its grid (D444), none to an unlabelled one', () => {
    const l = lay('block\nblock:g["Group label"]\na\nend\nblock:h\nb\nend');
    const group = byId(l, 'g');
    const a = byId(l, 'a');
    // The label (110 × 17.5) at the padding below the top; the grid below the band.
    expect(group.label).toMatchObject({ y: group.cell.y + 8, width: 110, height: 17.5 });
    expect(a.cell.y).toBe(group.cell.y + 8 + 17.5 + 8);
    // As wide as its label, with v12's composite padding (0): `a` is widened to fill it.
    expect(group.cell.width).toBe(110);
    expect(group.label!.x).toBe(group.cell.x);
    expect(a.cell.width).toBe(110 - 2 * 8);
    expect(byId(l, 'h').label).toBeUndefined();
    expect(byId(l, 'b').cell.y).toBe(byId(l, 'h').cell.y + 8);
  });

  it('keeps v12’s even stretch: a spanning composite can end narrower than its grid', () => {
    const { model, config } = fixture(
      'nightly-check/nested-spanning-composite-stretched-by-a-sibling'
    );
    const l = layoutBlock(model, blockTestContext(theme, config));
    const i = byId(l, 'i');
    const e = byId(l, 'e');
    // `e` ends past `i` (as v12 drew it), and the invariant counts its row as overflowing.
    expect(right(e.box) - right(i.box)).toBeGreaterThan(50);
    expect(blockLayoutViolations(l)).toEqual([]);
  });

  it('stretches a shorter widest composite to its row sibling height (#1194)', () => {
    // Repro from #1194: `ingest` (2 cols x 1 row) is widest, `transform` (1 col x 2 rows) is tallest.
    const { model, config, resolved } = fixture('baseline/palette/style-beats-the-palette');
    const l = layoutBlock(model, blockTestContext(theme, config));
    expect(resolved.theme).toBe('redux-color');
    const ingest = byId(l, 'ingest');
    const transform = byId(l, 'transform');
    const store = byId(l, 'store');
    expect(ingest.cell.height).toBeCloseTo(transform.cell.height, 9);
    expect(store.cell.height).toBeCloseTo(transform.cell.height, 9);
    // Label band (D444) stays at the top and children fill the remaining height below it.
    expect(ingest.label!.y).toBeCloseTo(ingest.cell.y + l.padding, 9);
    const band = l.padding + ingest.label!.height;
    const expectedChildH = ingest.cell.height - band - 2 * l.padding;
    expect(byId(l, 'a').cell.height).toBeCloseTo(expectedChildH, 9);
    expect(byId(l, 'b').cell.height).toBeCloseTo(expectedChildH, 9);
    expect(byId(l, 'a').cell.y).toBeCloseTo(ingest.cell.y + band + l.padding, 9);
    expect(blockLayoutViolations(l)).toEqual([]);
  });

  it('distributes stretched composite height evenly across child rows and keeps label band on top (#1194)', () => {
    // `wide` (columns 2, 2 rows = 4 children, labelled) is widest; `tall` (columns 1, 4 rows) is tallest.
    const l = lay(
      [
        'block',
        '  columns 2',
        '  block:wide["Wide"]',
        '    columns 2',
        '    a["AAAA"] b["BBBB"]',
        '    c d',
        '  end',
        '  block:tall',
        '    columns 1',
        '    t1 t2 t3 t4',
        '  end',
      ].join('\n')
    );
    const wide = byId(l, 'wide');
    const tall = byId(l, 'tall');
    expect(wide.cell.width).toBeCloseTo(tall.cell.width, 9);
    expect(wide.cell.height).toBeCloseTo(tall.cell.height, 9);
    expect(wide.label!.y).toBeCloseTo(wide.cell.y + l.padding, 9);
    const band = l.padding + wide.label!.height;
    // 2 rows in `wide`: remaining height after band and 3 paddings divided evenly by 2.
    const expectedRowH = (wide.cell.height - band - 3 * l.padding) / 2;
    expect(byId(l, 'a').cell.height).toBeCloseTo(expectedRowH, 9);
    expect(byId(l, 'b').cell.height).toBeCloseTo(expectedRowH, 9);
    expect(byId(l, 'c').cell.height).toBeCloseTo(expectedRowH, 9);
    expect(byId(l, 'd').cell.height).toBeCloseTo(expectedRowH, 9);
    expect(byId(l, 'a').cell.y).toBeCloseTo(wide.cell.y + band + l.padding, 9);
    expect(byId(l, 'c').cell.y).toBeCloseTo(
      wide.cell.y + band + l.padding + expectedRowH + l.padding,
      9
    );
    expect(blockLayoutViolations(l)).toEqual([]);
  });

  it('leaves rows unchanged when the widest composite is already the tallest (#1194)', () => {
    // `big` is both widest (2 cols) and tallest (2 rows); `small` (1 col, 1 row) is stretched both ways.
    const l = lay(
      [
        'block',
        '  columns 2',
        '  block:big',
        '    columns 2',
        '    a b',
        '    c d',
        '  end',
        '  block:small',
        '    e',
        '  end',
      ].join('\n')
    );
    const big = byId(l, 'big');
    const small = byId(l, 'small');
    // 2 * (44 + 8) + 8 = 112 wide; 2 * (41.5 + 8) + 8 = 107 tall.
    expect(big.cell).toMatchObject({ width: 112, height: 107 });
    expect(small.cell).toMatchObject({ width: 112, height: 107 });
    expect(byId(l, 'a').cell).toMatchObject({ width: 44, height: 41.5 });
    expect(byId(l, 'e').cell).toMatchObject({ width: 112 - 16, height: 107 - 16 });
    expect(blockLayoutViolations(l)).toEqual([]);
  });

  it('subtracts a composite label band before distributing stretched height and never yields negative child heights (D444, D445)', () => {
    const child: GridNode = {
      space: false,
      span: 1,
      band: 0,
      children: [],
      w: 50,
      h: 0,
      x: 0,
      y: 0,
    };
    const composite: GridNode = {
      space: false,
      span: 1,
      band: 100,
      children: [child],
      w: 0,
      h: 0,
      x: 0,
      y: 0,
    };
    const sibling: GridNode = {
      space: false,
      span: 1,
      band: 0,
      children: [],
      w: 20,
      h: 130,
      x: 0,
      y: 0,
    };
    const root: GridNode = {
      space: false,
      span: 1,
      columns: 2,
      band: 0,
      children: [composite, sibling],
      w: 0,
      h: 0,
      x: 0,
      y: 0,
    };
    // composite is wider (74 > 20) and shorter (1*(0+12)+12+100 = 124 < 130):
    // stretches vertically to 130 with child height (130 - 100 - 24) / 1 = 6 >= 0.
    sizeGrid(root, 12, 16);
    expect(composite.h).toBe(130);
    expect(sibling.h).toBe(130);
    expect(child.h).toBe(6);
  });
});

describe('edges (D441)', () => {
  const ends = (l: BlockLayout) =>
    l.edges.map((e) => {
      const p0 = e.points[0]!;
      const p1 = e.points.at(-1)!;
      const a = byId(l, e.start);
      const b = byId(l, e.end);
      return [
        outlineDistance(a.outline!, { x: p0.x - a.centre.x, y: p0.y - a.centre.y }),
        outlineDistance(b.outline!, { x: p1.x - b.centre.x, y: p1.y - b.centre.y }),
      ];
    });

  it('draws a straight segment between the centres, clipped at both outlines', () => {
    const l = lay('block\na --> b\nc(("c")) --> d{"d"}');
    const [ab] = l.edges;
    expect(ab!.kind).toBe('line');
    expect(ab!.points).toEqual([
      { x: 44, y: 0 },
      { x: 48, y: 0 },
      { x: 52, y: 0 },
    ]);
    for (const [s, t] of ends(l)) {
      expect(s).toBeLessThan(1e-9);
      expect(t).toBeLessThan(1e-9);
    }
  });

  it('overlaps parallel edges, as v12', () => {
    const l = lay('block\na --> b\na --> b');
    expect(l.edges[0]!.points).toEqual(l.edges[1]!.points);
  });

  it('resolves an edge end to the first block of a reused id, not the first drawn (#5588)', () => {
    // The second `block:g` re-opens the first group, so the duplicate `a` is drawn before
    // the first block of the id; the edge must still start on the first block's outline.
    const l = lay(
      'block\n  block:g\n    x\n  end\n  a("first")\n  block:g\n    a("second")\n  end\n  a --> b\n'
    );
    const [e] = l.edges;
    const p0 = e!.points[0]!;
    const first = l.blocks.find((b) => b.ast === 'block:a')!;
    const second = l.blocks.find((b) => b.ast === 'block:a@2')!;
    expect(
      outlineDistance(first.outline!, { x: p0.x - first.centre.x, y: p0.y - first.centre.y })
    ).toBeLessThan(1e-9);
    expect(
      outlineDistance(second.outline!, { x: p0.x - second.centre.x, y: p0.y - second.centre.y })
    ).toBeGreaterThan(0);
  });

  it('draws a self-loop as a visible arc from the outline back to it', () => {
    const l = lay('block\na --> a');
    const loop = l.edges[0]!;
    const a = byId(l, 'a');
    expect(loop.kind).toBe('loop');
    expect(loop.points).toHaveLength(4);
    const [s, c1, c2, t] = loop.points as [
      typeof a.centre,
      typeof a.centre,
      typeof a.centre,
      typeof a.centre,
    ];
    // On the top and on the right side, its control points out past the box.
    expect(s.y).toBeCloseTo(a.box.y, 9);
    expect(t.x).toBeCloseTo(right(a.box), 9);
    expect(c1.y).toBeLessThan(a.box.y);
    expect(c2.x).toBeGreaterThan(right(a.box));
    expect(Math.hypot(t.x - s.x, t.y - s.y)).toBeGreaterThan(0);
    expect(ends(l)[0]!.every((d) => d < 1e-9)).toBe(true);
  });

  it('clips an edge to a composite at its outline, and to a block inside it', () => {
    const l = lay('block\nblock:g\na b\nend\nc\na --> g\ng --> c');
    expect(blockLayoutViolations(l)).toEqual([]);
    for (const [s, t] of ends(l)) {
      expect(s).toBeLessThan(1e-9);
      expect(t).toBeLessThan(1e-9);
    }
  });

  it('centres an edge label on the centres’ midpoint', () => {
    const l = lay('block\na-- "go" -->b');
    const label = l.edges[0]!.label!;
    expect(label.x + label.width / 2).toBe(48);
    expect(label.y + label.height / 2).toBe(0);
  });

  it('slides a tag that would sit on a block’s border along its edge, clear of it (#1362)', () => {
    // `check -- "yes" --> work`: the centres' midpoint is on the top border of `Work`.
    const { model, config } = fixture('baseline/themes/neo-dark');
    const l = layoutBlock(model, blockTestContext(theme, config));
    const e = l.edges.find((x) => x.start === 'check' && x.end === 'work')!;
    const tag = e.label!;
    const s = e.points[0]!;
    const t = e.points.at(-1)!;
    // Every point on the tag's outline is on one side of each block's outline.
    const inside = (b: BlockNodeLayout, p: Point): boolean => {
      const dx = p.x - b.centre.x;
      const dy = p.y - b.centre.y;
      const exit = clipOutline(b.outline!, dx, dy);
      return Math.hypot(dx, dy) < Math.hypot(exit.x, exit.y);
    };
    const rim: Point[] = [];
    for (let k = 0; k <= 40; k++) {
      const f = k / 40;
      rim.push(
        { x: tag.x + f * tag.width, y: tag.y },
        { x: tag.x + f * tag.width, y: tag.y + tag.height }
      );
      rim.push(
        { x: tag.x, y: tag.y + f * tag.height },
        { x: tag.x + tag.width, y: tag.y + f * tag.height }
      );
    }
    for (const b of l.blocks.filter((x) => x.outline)) {
      const sides = new Set(rim.map((p) => inside(b, p)));
      expect([b.id, sides.size]).toEqual([b.id, 1]);
    }
    // The edge is too short for the tag between the borders and the head, so it sits beside
    // the edge, 2 px clear of it, between the ends …
    const c = { x: tag.x + tag.width / 2, y: tag.y + tag.height / 2 };
    const len = Math.hypot(t.x - s.x, t.y - s.y);
    const u = { x: (t.x - s.x) / len, y: (t.y - s.y) / len };
    const k = (c.x - s.x) * u.x + (c.y - s.y) * u.y;
    const across = (tag.width / 2 + 2) * Math.abs(u.y) + (tag.height / 2 + 2) * Math.abs(u.x);
    expect(Math.abs((c.x - s.x) * u.y - (c.y - s.y) * u.x)).toBeCloseTo(across, 6);
    expect(k).toBeGreaterThan(0);
    expect(k).toBeLessThan(len);
    // … and the arrowhead at `work` (the last `head` px of the edge) is not under it.
    const head = markerTrim(e.arrowTypeEnd, arrowheads(theme));
    expect(head).toBeGreaterThan(0);
    for (const d of [0, head / 2, head - 0.01]) {
      const p = { x: t.x - u.x * d, y: t.y - u.y * d };
      const under =
        p.x > tag.x && p.x < tag.x + tag.width && p.y > tag.y && p.y < tag.y + tag.height;
      expect([d, under]).toEqual([d, false]);
    }
    // Nor are the corners of its base, beside the line.
    const g = arrowheads(theme);
    const base = { x: t.x - u.x * (g.gap + g.length), y: t.y - u.y * (g.gap + g.length) };
    for (const side of [-1, 1]) {
      const p = {
        x: base.x - side * u.y * (g.width / 2),
        y: base.y + side * u.x * (g.width / 2),
      };
      const under =
        p.x > tag.x && p.x < tag.x + tag.width && p.y > tag.y && p.y < tag.y + tag.height;
      expect([side, under]).toEqual([side, false]);
    }
  });
});

describe('block arrows (#1193)', () => {
  // v12 sized an arrow from its drawn polygon, so the four-way arrow's heads stay inside its
  // cell and the grid's padding stays between neighbouring arrows.
  it('keeps every pair of arrow polygons at least block.padding apart', () => {
    const { model, config } = fixture(
      'nightly-check/should-handle-block-arrows-in-different-directions'
    );
    const l = layoutBlock(model, blockTestContext(theme, config, gridMeasurer));
    const arrows = l.blocks.filter((b) => b.shape === 'block-arrow').map((b) => b.box);
    expect(arrows).toHaveLength(7);
    for (const [i, a] of arrows.entries()) {
      for (const b of arrows.slice(i + 1)) {
        const gapX = Math.max(b.x - right(a), a.x - right(b));
        const gapY = Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height));
        expect(Math.max(gapX, gapY)).toBeGreaterThanOrEqual(l.padding - 1e-9);
      }
    }
  });
});

describe('bounds (D224) and degenerate input (D445)', () => {
  it('cover everything drawn, plus 5 px', () => {
    const l = lay('block\na --> a');
    const a = byId(l, 'a');
    expect(l.bounds.x).toBe(a.box.x - 5);
    expect(right(l.bounds)).toBeCloseTo(Math.max(...l.edges[0]!.points.map((p) => p.x)) + 5, 9);
    expect(l.bounds.y).toBeCloseTo(Math.min(...l.edges[0]!.points.map((p) => p.y)) - 5, 9);
  });

  it('leave a space that ends a row out, as v12 drew nothing there', () => {
    const l = lay('block\na space');
    expect(right(l.bounds)).toBe(44 + 5);
  });

  it('lay out an empty diagram, and a padding that is not a number of 0 or more as 8', () => {
    // `block` alone is rejected; its model (no blocks) still lays out.
    const empty = parsedBlock('block\n').model;
    expect(layoutBlock(empty, blockTestContext(theme)).bounds).toEqual({
      x: -5,
      y: -5,
      width: 10,
      height: 10,
    });
    for (const padding of [Number.NaN, -3, 'x', Infinity]) {
      expect(lay('block\na b', { padding }).padding).toBe(8);
    }
    expect(lay('block\na b', { padding: 0 }).blocks[1]!.cell.x).toBe(44);
    // Past 1,000 the padding is cut to 1,000 (D445); the warning is the plugin's (block.spec.ts).
    expect(lay('block\na b', { padding: 1e9 }).padding).toBe(1000);
    expect(lay('block\na b', { padding: 1000 }).padding).toBe(1000);
  });

  it('lay out the degenerate fixtures without NaN', () => {
    for (const path of [
      'nightly-check/columns-zero-reads-as-auto',
      'nightly-check/span-zero-reads-as-one',
      'nightly-check/span-over-the-cap-is-cut',
      'nightly-check/block-arrow-directions-with-blanks',
    ]) {
      const { model, config } = fixture(path);
      expect(blockLayoutViolations(layoutBlock(model, blockTestContext(theme, config)))).toEqual(
        []
      );
    }
  });
});

describe('block layout invariants on the e2e fixtures', () => {
  it('flags sibling blocks in the same grid row with unequal cell heights (#1194)', () => {
    const top = lay('block\n  a b');
    const unevenTop: BlockLayout = {
      ...top,
      blocks: top.blocks.map((b) =>
        b.id === 'a'
          ? { ...b, cell: { ...b.cell, y: b.cell.y + 5, height: b.cell.height - 10 } }
          : b
      ),
    };
    expect(blockLayoutViolations(unevenTop)).toEqual([expect.stringContaining('row siblings')]);

    const nested = lay('block\n  block:g\n    a b\n  end');
    const unevenNested: BlockLayout = {
      ...nested,
      blocks: nested.blocks.map((b) =>
        b.id === 'a'
          ? { ...b, cell: { ...b.cell, y: b.cell.y + 5, height: b.cell.height - 10 } }
          : b
      ),
    };
    expect(blockLayoutViolations(unevenNested)).toEqual([expect.stringContaining('row siblings')]);
  });

  it.each(FIXTURES)('%s', async (path) => {
    const { model, config, resolved } = fixture(path);
    const sourceTheme = await blockTestTheme(resolved);
    const layout = layoutBlock(model, blockTestContext(sourceTheme, config));
    expect(blockLayoutViolations(layout)).toEqual([]);
  });
});
