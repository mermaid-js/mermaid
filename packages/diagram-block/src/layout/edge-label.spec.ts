import { describe, expect, it, vi } from 'vitest';
import type { Arrowheads } from '@mermaid-js/shared/svg/arrowheads';
import { parseBlock } from '../parser/index.ts';
import { rectAgainstOutline, type Outline } from '../shapes/outline.ts';
import { blockTestContext, blockTestTheme } from '../test-context.ts';
import { clearTags } from './edge-label.ts';
import { layoutBlock } from './layout.ts';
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

  it('bails out early and skips arrowheads when no straight edge has a label', () => {
    const blocks = [rect('a', 0, 0, 40, 40), rect('b', 100, 0, 40, 40)];
    const edges = [
      { ...edge('a', 'b', 20, 80, tagAt(50, 0)), label: undefined },
    ] as unknown as BlockEdgeLayout[];
    const getHeads = vi.fn(() => heads);
    const out = clearTags(edges, blocks, getHeads);
    expect(out).toBe(edges);
    expect(getHeads).not.toHaveBeenCalled();
  });

  it('uses the 2D spatial grid on large graphs with multiple labelled edges', () => {
    const blocks: BlockNodeLayout[] = [rect('c', 500, 50, 1200, 400)];
    for (let i = 0; i < 40; i++) {
      blocks.push(rect(`n${i}`, i * 60, (i % 4) * 50, 40, 30, 0));
    }
    const edges = [
      edge('n0', 'n8', 20, 460, tagAt(240, 0)),
      edge('n20', 'n28', 1220, 1660, tagAt(1440, 0)),
    ];
    const out = clearTags(edges, blocks, heads);
    expect(out).toHaveLength(2);
    // Tag on n0->n8 starts at x=240 (inside n4 at 220..260) and must slide clear of n4.
    const n4 = blocks.find((b) => b.id === 'n4')!;
    const first = out[0]!.label!;
    expect(first.x + first.width <= n4.box.x || first.x >= n4.box.x + n4.box.width).toBe(true);
    // Batched spatial-grid placement matches running each edge alone on the full block list.
    const single0 = clearTags([edges[0]!], blocks, heads)[0]!.label!;
    const single1 = clearTags([edges[1]!], blocks, heads)[0]!.label!;
    expect(out[0]!.label).toEqual(single0);
    expect(out[1]!.label).toEqual(single1);
  });

  it('preserves beside() tie-breaks, tangent border tolerance, and exact diamond-tip clearance', async () => {
    const ctx = blockTestContext(await blockTestTheme());
    const place = (src: string) => layoutBlock(parseBlock(src).model, ctx).edges.at(-1)!.label!;

    // Exact symmetry tie in beside(): must keep side=-1 (x≈92.76, y≈3.86), not flip on 1-ULP reassociation.
    const tie = place(
      'block\n  columns 2\n  n0["xx"]\n  n1["xxxxxxxx"]\n  space\n  n2["xxxx"]\n  n3["xxxx"]\n  space\n  n4["xxxxxx"]\n  space\n  n1 -- "(7,3)" --> n4\n'
    );
    expect(tie.x).toBeCloseTo(92.76, 1);
    expect(tie.y).toBeCloseTo(3.86, 1);

    // Tag flush against n1.box.x within floating-point dust (~3e-14): the rim sampling decides
    // it, as it always did, and the tag stays where it was before the outlines were tested exactly.
    const tangent = place(
      'block\n  columns 5\n  n0["xx"]\n  space\n  n1["xxxxxxxx"]\n  space\n  n2["xxxxxx"]\n  space\n  n3["xx"]\n  n1 -- "(176,0)" --> n2\n  n3 -- "(176,1)" --> n2\n  n2 -- "(176,2)" --> n0\n'
    );
    expect(tangent.x).toBeCloseTo(282.65, 1);
    expect(tangent.y).toBeCloseTo(-36.1, 1);

    // Sharp diamond tip (n3 top vertex at y=25.0) pokes 0.1px into the y=-1 clearance box; exact
    // outline testing detects it (unlike 1px rim sampling) and places the tag cleanly below n3.
    const diamondTip = place(
      'block\n  columns 2\n  n0{"xxxxxxxx"}\n  n1{"xx"}\n  n2{"xxxxxxxxxx"}\n  space\n  n3{"xxxx"}\n  space\n  n4{"xxxxxxxx"}\n  space\n  n4 -- "(7,4)" --> n0\n'
    );
    expect(diamondTip.x).toBeCloseTo(28.66, 1);
    expect(diamondTip.y).toBeCloseTo(88, 1);
  });

  it('keeps a tag whose side lies on its block’s border where the rim sampling put it', async () => {
    // On the line, the first spot a tag may take has its side on the border of the block the
    // edge leaves. Whether that spot is clear is a matter of rounding. A tolerance called it
    // clear here, and the tag then went on the line, against the stadium, over the edge's start.
    const ctx = blockTestContext(await blockTestTheme());
    const place = (src: string) => layoutBlock(parseBlock(src).model, ctx).edges.at(-1)!.label!;
    const cases: [src: string, x: number, y: number][] = [
      [
        'block\n  columns 2\n  n0(["xxxxxxxxxx"])\n  n1(["xxxx"])\n  n2(["xxxx"])\n  space\n  n3(["xx"])\n  n4(["xxxxxxxx"])\n  n5(["xxxx"])\n  n6(["xxxx"])\n  n1 -- "(8,8)" --> n3\n',
        126.53,
        -22.43,
      ],
      [
        'block\n  columns 2\n  n0(["xx"])\n  n1(["xxxx"])\n  n2(["xxxxxxxx"])\n  n3(["xxxxxxxxxx"])\n  n4(["xxxxxx"])\n  space\n  n5(["xxxxxxxx"])\n  space\n  n6(["xxxxxx"])\n  space\n  n3 -- "(1,1)" --> n5\n',
        122.53,
        4.62,
      ],
      [
        'block\n  columns 2\n  n0(["xxxxxxxxxx"])\n  space\n  n1(["xx"])\n  space\n  n2(["xxxxxxxxxx"])\n  n3(["xx"])\n  space\n  n4(["xx"])\n  n5(["xxxxxxxx"])\n  n6(["xxxxxx"])\n  space\n  n2 -- "(8,6)" --> n6\n',
        76.73,
        25.67,
      ],
    ];
    for (const [src, x, y] of cases) {
      const tag = place(src);
      expect(tag.x).toBeCloseTo(x, 1);
      expect(tag.y).toBeCloseTo(y, 1);
    }
  });
});

describe('rectAgainstOutline analytical classification', () => {
  it('classifies plain and rounded rectangles accurately', () => {
    const plain: Outline = { kind: 'rect', width: 100, height: 60, rx: 0 };
    expect(rectAgainstOutline(plain, -20, -10, 20, 10)).toBe('in');
    expect(rectAgainstOutline(plain, -50, -10, 20, 10)).toBe('cross');
    expect(rectAgainstOutline(plain, 30, -10, 60, 10)).toBe('cross');

    const rounded: Outline = { kind: 'rect', width: 100, height: 60, rx: 20 };
    // Strictly inside
    expect(rectAgainstOutline(rounded, -10, -10, 10, 10)).toBe('in');
    // Inside AABB corner cut-out, strictly outside rounded corner circle centred at (30, 10) r=20
    expect(rectAgainstOutline(rounded, 46, 26, 49, 29)).toBe('out');
    // Straddling the rounded corner arc
    expect(rectAgainstOutline(rounded, 40, 20, 49, 29)).toBe('cross');
  });

  it('classifies ellipses and cylinders accurately', () => {
    const ellipse: Outline = { kind: 'ellipse', rx: 50, ry: 30 };
    expect(rectAgainstOutline(ellipse, -10, -10, 10, 10)).toBe('in');
    expect(rectAgainstOutline(ellipse, 40, 24, 49, 29)).toBe('out');
    expect(rectAgainstOutline(ellipse, 20, 10, 49, 29)).toBe('cross');

    const cyl: Outline = { kind: 'cylinder', width: 100, height: 80, ry: 15 };
    // Strictly inside barrel
    expect(rectAgainstOutline(cyl, -20, -20, 20, 20)).toBe('in');
    // Outside top cap curve near AABB corner
    expect(rectAgainstOutline(cyl, 45, -39, 49, -35)).toBe('out');
    // Crossing cap curve
    expect(rectAgainstOutline(cyl, 20, -39, 45, -25)).toBe('cross');
  });

  it('classifies centered diamonds and general/concave polygons accurately', () => {
    const diamond: Outline = {
      kind: 'polygon',
      points: [
        { x: 0, y: -40 },
        { x: 60, y: 0 },
        { x: 0, y: 40 },
        { x: -60, y: 0 },
      ],
    };
    expect(rectAgainstOutline(diamond, -10, -10, 10, 10)).toBe('in');
    expect(rectAgainstOutline(diamond, 40, 25, 55, 38)).toBe('out');
    expect(rectAgainstOutline(diamond, 20, 10, 50, 30)).toBe('cross');

    // Concave arrow-like polygon with a notch at top-right (0..20, -20..0)
    const concave: Outline = {
      kind: 'polygon',
      points: [
        { x: -20, y: -20 },
        { x: 0, y: -20 },
        { x: 0, y: 0 },
        { x: 20, y: 0 },
        { x: 20, y: 20 },
        { x: -20, y: 20 },
      ],
    };
    // Strictly inside the lower-left lobe
    expect(rectAgainstOutline(concave, -15, 5, -5, 15)).toBe('in');
    // Inside the concave cut-out (outside polygon, touching boundary edges at x=0 and y=0)
    expect(rectAgainstOutline(concave, 0, -15, 15, 0)).toBe('out');
    // Inside polygon, touching outer boundary edge at x=-20
    expect(rectAgainstOutline(concave, -20, 5, -5, 15)).toBe('cross');
    // Concave notch vertex (0,0) pokes strictly into rect
    expect(rectAgainstOutline(concave, -5, -5, 5, 5)).toBe('cross');
  });
});
