import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Warning } from '@mermaid-js/core';
import {
  layoutQuadrant,
  parseQuadrant,
  type QuadrantLayout,
  type QuadrantModel,
  type QuadrantTextAnchor,
} from '@mermaid-js/diagram-quadrant';
import { quadrantLayoutViolations } from '@mermaid-js/diagram-quadrant/testing';
import { REPO_ROOT, corpusFromDir } from '../corpus.ts';
import { modelDivergenceIds } from '../divergences.ts';
import { DIVERGENCES_DIR } from '../registry.ts';
import type { CorpusItem } from '../types.ts';
import {
  v12Quadrant,
  v13QuadrantConfig,
  type V12QuadrantData,
  type V12QuadrantText,
} from './v12.ts';

/**
 * Builder parity (spec #289 T3): `layoutQuadrant` equals v12's `getQuadrantData()` to 0.01 px on
 * rects, lines, text anchors, radii and styled point paints, over the e2e fixtures.
 * Theme colours are left out: the oracle's default point fill is `hsl(240, 100%, NaN%)` (D231),
 * and v13 reads them from the theme. The models are the v13 parser's (#301), so the layout
 * invariants also run on parser-produced fixtures (T3's done-when).
 *
 * Paints: a point's fill and stroke are compared with v12's, `#` added (D235), where a style sets
 * them. v12's default (its `quadrantPointFill`, `hsl(240, 100%, NaN%)`) reads as `null`, the
 * layout's "use the theme".
 *
 * D226's one source compares with v12's values as literals (D863, #1615). The corpus half still
 * reads v12 live: it runs over every e2e fixture, so it moves to the v12 capture (#1607).
 */

/** The v13 parser's model of `source`; it must parse without errors. */
function model(source: string): QuadrantModel {
  const result = parseQuadrant(source);
  const errors = result.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) throw new Error(errors.map((d) => d.message).join('\n'));
  return result.model;
}

async function corpus(): Promise<CorpusItem[]> {
  const items: CorpusItem[] = [];
  const dir = 'e2e/diagrams/quadrant-chart';
  for await (const item of corpusFromDir(join(REPO_ROOT, dir), dir)) items.push(item);
  return items;
}

type Flat = Record<string, number | string>;

const anchor = (t: QuadrantTextAnchor) => ({
  text: t.label.text,
  x: t.x,
  y: t.y,
  fontSize: t.fontSize,
  anchor: t.anchor,
  baseline: t.baseline,
  rotation: t.rotation,
});

const v12Anchor = (t: V12QuadrantText) => ({
  text: t.text,
  x: t.x,
  y: t.y,
  fontSize: t.fontSize,
  anchor: t.verticalPos === 'left' ? 'start' : 'middle',
  baseline: t.horizontalPos === 'top' ? 'hanging' : 'middle',
  rotation: t.rotation,
});

/** The v13 layout, without theme colours, in v12's terms and order. */
const v13Shape = (l: QuadrantLayout) => ({
  quadrants: l.quadrants.map((q) => ({
    x: q.x,
    y: q.y,
    width: q.width,
    height: q.height,
    text: anchor(q.text),
  })),
  borders: l.borders.map(({ x1, y1, x2, y2, strokeWidth }) => ({ x1, y1, x2, y2, strokeWidth })),
  axisLabels: l.axisLabels.map((a) => anchor(a.text)),
  points: l.points.map((p) => ({
    x: p.cx,
    y: p.cy,
    radius: p.radius,
    fill: p.fill ?? null,
    stroke: p.stroke ?? null,
    strokeWidth: p.strokeWidth,
    text: anchor(p.text),
  })),
  title: l.title ? anchor(l.title) : null,
});

/** A v12 point paint: its NaN default is `null` (the theme's), a style's colour gets its `#`. */
const paint = (colour: string): string | null =>
  colour.includes('NaN') ? null : colour.startsWith('#') ? colour : `#${colour}`;

/** A v12 quadrant as compared: its theme fill left out. */
type V12Quadrant = Omit<V12QuadrantData['quadrants'][number], 'fill'>;

/** v12's quadrants, without theme colours. */
const v12Quadrants = (quadrants: readonly V12Quadrant[]) =>
  quadrants.map((q) => ({
    x: q.x,
    y: q.y,
    width: q.width,
    height: q.height,
    text: v12Anchor(q.text),
  }));

/** v12's builder output, without theme colours; points in source order (v12 prepends). */
const v12Shape = (d: V12QuadrantData) => ({
  quadrants: v12Quadrants(d.quadrants),
  borders: d.borderLines.map(({ x1, y1, x2, y2, strokeWidth }) => ({
    x1,
    y1,
    x2,
    y2,
    strokeWidth,
  })),
  axisLabels: d.axisLabels.map(v12Anchor),
  points: [...d.points].reverse().map((p) => ({
    x: p.x,
    y: p.y,
    radius: p.radius,
    fill: paint(p.fill),
    stroke: paint(p.strokeColor),
    strokeWidth: Number.parseFloat(p.strokeWidth),
    text: v12Anchor(p.text),
  })),
  title: d.title ? v12Anchor(d.title) : null,
});

/** D226's source: a point v12 read as `0x5` (2455 px), and one it drew in the chart. */
const D226_SOURCE = 'quadrantChart\n  Bad: [0x5, 0.5]\n  Good: [0.5, 0.5]\n';

/**
 * v12 12.2.0's `getQuadrantData()` for {@link D226_SOURCE}, printed once from v12 (D863, #1615):
 * its points' centres in source order, and its quadrants.
 */
const V12_D226: {
  points: readonly { x: number; y: number }[];
  quadrants: readonly V12Quadrant[];
} = {
  points: [
    { x: 2455, y: 250 },
    { x: 250, y: 250 },
  ],
  quadrants: [
    { x: 250, y: 5, width: 245, height: 245, text: v12Label(372.5, 10, '#131300') },
    { x: 5, y: 5, width: 245, height: 245, text: v12Label(127.5, 10, '#0e0e00') },
    { x: 5, y: 250, width: 245, height: 245, text: v12Label(127.5, 255, '#090900') },
    { x: 250, y: 250, width: 245, height: 245, text: v12Label(372.5, 255, '#040400') },
  ],
};

/** v12's empty quadrant label at `x`, `y`: 16 px, centred, hanging, not rotated. */
function v12Label(x: number, y: number, fill: string): V12QuadrantText {
  return {
    text: '',
    fill,
    x,
    y,
    fontSize: 16,
    verticalPos: 'center',
    horizontalPos: 'top',
    rotation: 0,
  };
}

/** `value` flattened to `path → leaf`. */
function flatten(value: unknown, path = '', out: Flat = {}): Flat {
  if (value === null || typeof value !== 'object') out[path] = value as number | string;
  else if (Array.isArray(value)) {
    out[`${path}.length`] = value.length;
    value.forEach((v, i) => flatten(v, `${path}[${i}]`, out));
  } else for (const [k, v] of Object.entries(value)) flatten(v, path ? `${path}.${k}` : k, out);
  return out;
}

/** Every leaf where `a` and `b` differ, numbers by more than 0.01. */
function differences(a: unknown, b: unknown): string[] {
  const fa = flatten(a);
  const fb = flatten(b);
  const out: string[] = [];
  for (const key of new Set([...Object.keys(fa), ...Object.keys(fb)])) {
    const x = fa[key];
    const y = fb[key];
    const same = typeof x === 'number' && typeof y === 'number' ? Math.abs(x - y) <= 0.01 : x === y;
    if (!same) out.push(`${key}: v13 ${String(x)}, v12 ${String(y)}`);
  }
  return out;
}

describe('quadrant layout parity with v12 getQuadrantData()', () => {
  it('equals v12 on the corpus, to 0.01 px', async () => {
    const items = await corpus();
    // v12's 14 e2e fixtures, the 18 baselines (#317 and later), the override fixtures of #1039
    // and #1265, and #1397's two label-syntax fixtures.
    expect(items.length).toBe(14 + 18 + 4);
    const problems: string[] = [];
    // A source with a listed model divergence draws other text than v12 by design (D561).
    const divergent = modelDivergenceIds(fileURLToPath(DIVERGENCES_DIR));
    for (const item of items) {
      if (divergent.has(item.id)) continue;
      // The oracle's getDiagramFromText skips front matter, so v12 here never sees a front-matter
      // title (D218); quadrant.spec.ts in mermaid checks that one through the public API.
      const front = item.source.startsWith('---\n')
        ? item.source.slice(4, item.source.indexOf('\n---', 3))
        : '';
      if (/^title:/m.test(front)) continue;
      const v12 = await v12Quadrant(item.source);
      if (!v12.accepted) {
        problems.push(`${item.id}: v12 rejected it: ${v12.error}`);
        continue;
      }
      const warnings: Warning[] = [];
      const layout = layoutQuadrant(model(item.source), v13QuadrantConfig(item.source), (w) =>
        warnings.push(w)
      );
      for (const d of differences(v13Shape(layout), v12Shape(v12.data)))
        problems.push(`${item.id}: ${d}`);
      for (const v of quadrantLayoutViolations(layout)) problems.push(`${item.id}: ${v}`);
      for (const w of warnings) problems.push(`${item.id}: unexpected ${w.code}`);
    }
    expect(problems).toEqual([]);
  });

  it('leaves out the point v12 drew at x = 2455 (0x5), and keeps v12 for the rest (D226)', () => {
    const source = D226_SOURCE;
    const warnings: Warning[] = [];
    const layout = layoutQuadrant(model(source), v13QuadrantConfig(source), (w) =>
      warnings.push(w)
    );
    const v12Points = V12_D226.points;
    expect(v12Points[0]!.x).toBeCloseTo(2455, 2);
    expect(warnings.map((w) => [w.code, w.astIds])).toEqual([
      ['QUADRANT_POINT_INVALID', ['pt:Bad']],
    ]);
    expect(layout.points.map((p) => [p.ast, p.cx, p.cy])).toEqual([
      ['pt:Good', v12Points[1]!.x, v12Points[1]!.y],
    ]);
    expect(differences(v13Shape(layout).quadrants, v12Quadrants(V12_D226.quadrants))).toEqual([]);
  });
});
