import { beforeAll, describe, expect, it } from 'vitest';
import { MermaidError, UnsupportedFormatError, type ExtensionPlugin, type Mermaid } from 'mermaid';
import { tableMeasurer } from '@mermaid-js/core/text';
import { quadrant } from '@mermaid-js/diagram-quadrant';
import { parseQuadrant } from '@mermaid-js/diagram-quadrant/testing';
import type { QuadrantLayout } from '@mermaid-js/diagram-quadrant/testing';
import { deterministicApi } from '../render-api.ts';

/**
 * What the quadrant renderer draws (#312, spec #289 T4), through the public `render()`: v12's
 * groups and classes, its text placement, theme colours (D152, D231), inline paints (D235),
 * core label layout (D225) and a bounding box that covers what is drawn (D224).
 */
let api: Mermaid;
/** Writes literal colours (`output.cssVariables: false`). */
let literal: Mermaid;
beforeAll(async () => {
  api = deterministicApi();
  literal = deterministicApi({ output: { cssVariables: false } });
});

const render = async (body: string, config = '', m = api): Promise<string> => {
  const head = config ? `---\nconfig:\n${config}\n---\n` : '';
  return (await m.render('q', `${head}quadrantChart\n${body}`)).svg;
};
const count = (svg: string, re: RegExp): number => svg.match(new RegExp(re, 'g'))?.length ?? 0;
/** The opening tag of the first element whose attributes match `re`. */
const tag = (svg: string, re: RegExp): string =>
  new RegExp(`<[a-z]+[^>]*${re.source}[^>]*>`).exec(svg)?.[0] ?? '';

const CHART = [
  'title Reach and engagement',
  'x-axis Low Reach --> High Reach',
  'y-axis Low Engagement --> High Engagement',
  'quadrant-1 We should expand',
  'quadrant-2 Need to promote',
  'quadrant-3 Re-evaluate',
  'quadrant-4 May be improved',
  'Campaign A: [0.3, 0.6]',
  'Campaign B: [0.45, 0.23]',
].join('\n');

describe('structure', () => {
  it("keeps v12's groups, in v12's order", async () => {
    const svg = await render(CHART);
    const order = [...svg.matchAll(/<g class="([a-z-]+)"/g)].map((m) => m[1]);
    expect(order.filter((c) => !['quadrant', 'data-point', 'label'].includes(c!))).toEqual([
      'main',
      'quadrants',
      'border',
      'data-points',
      'labels',
      'title',
    ]);
    expect(count(svg, /<g class="quadrant"/)).toBe(4);
    expect(count(svg, /<line /)).toBe(6);
    expect(count(svg, /<g class="data-point"/)).toBe(2);
    expect(count(svg, /<g class="label"/)).toBe(4);
  });

  it("keeps v12's empty groups when nothing is in them", async () => {
    const svg = await render('');
    for (const g of ['data-points', 'labels', 'title']) expect(svg).toContain(`<g class="${g}"/>`);
    // A quadrant without a label draws no empty <text> (v12 wrote one; MIGRATION).
    expect(count(svg, /<text/)).toBe(0);
    expect(count(svg, /<g class="quadrant" data-id="quadrant-\d"><rect [^>]*\/><\/g>/)).toBe(4);
  });

  it('draws the last-declared point first, so the first is on top (v12)', async () => {
    const svg = await render('A: [0.1, 0.1]\nB: [0.2, 0.2]\nC: [0.3, 0.3]');
    const ids = [...svg.matchAll(/<g class="data-point" data-id="([^"]*)"/g)].map((m) => m[1]);
    expect(ids).toEqual(['C', 'B', 'A']);
  });

  it('writes no element ids but the a11y title and description', async () => {
    const svg = (await api.render('m-7', 'quadrantChart\naccTitle: T\naccDescr: D\n' + CHART)).svg;
    expect([...svg.matchAll(/ id="([^"]*)"/g)].map((m) => m[1])).toEqual([
      'm-7',
      'm-7-title',
      'm-7-desc',
    ]);
    expect(svg).toContain('aria-labelledby="m-7-title"');
    expect(svg).toContain('aria-describedby="m-7-desc"');
  });

  it('puts data-id and data-ast on quadrants, points, axis labels and the title', async () => {
    const svg = await render(CHART);
    expect(svg).toContain('<g class="quadrant" data-id="quadrant-1" data-ast="q:1">');
    expect(svg).toContain('<g class="data-point" data-id="Campaign A" data-ast="pt:Campaign A">');
    expect(svg).toContain('<g class="label" data-id="x-axis-end" data-ast="ax:x/end">');
    expect(svg).toMatch(/<g class="title" data-id="title" data-ast="st:\d+">/);
  });
});

describe('text placement', () => {
  it("keeps v12's anchor, baseline and translate() rotate() placement for plain labels", async () => {
    const svg = await render(CHART);
    expect(tag(svg, /data-ast="ax:y"/)).toBeTruthy();
    const yLabel = /<g class="label" data-id="y-axis-start"[^>]*>(<text[^>]*>)/.exec(svg)![1]!;
    expect(yLabel).toContain('x="0" y="0"');
    expect(yLabel).toContain('dominant-baseline="hanging"');
    expect(yLabel).toContain('text-anchor="middle"');
    expect(yLabel).toMatch(/transform="translate\(5,[\d.]+\) rotate\(-90\)"/);
    // An axis with one label is start-anchored at the edge.
    const lone = await render('x-axis Low');
    expect(tag(lone, /text-anchor="start"/)).toContain('dominant-baseline="hanging"');
    // Without points, quadrant labels are centred (v12 `middle`).
    const empty = await render('quadrant-1 Q');
    expect(tag(empty, /fill="var\(--_q1t\)"/)).toContain('dominant-baseline="middle"');
  });
});

describe('labels (D225)', () => {
  it('stays one <text> for a plain label', async () => {
    const svg = await render('quadrant-1 Plain label');
    expect(svg).toMatch(/<text [^>]*>Plain label<\/text>/);
    expect(svg).not.toContain('<tspan');
  });

  it('breaks a quoted <br> and renders a markdown string', async () => {
    const br = await render('quadrant-1 "one<br>two"');
    expect(count(br, /<tspan /)).toBe(2);
    expect(br).not.toContain('&lt;br');
    const md = await render('quadrant-1 "`**bold** text`"');
    expect(md).toContain('font-weight="bold"');
    expect(md).not.toContain('**');
  });

  it('decodes entities', async () => {
    const svg = await render('quadrant-1 "a #amp; b"');
    expect(svg).toMatch(/>a &amp; b</);
  });

  it('lays a multi-line label out where one line would sit, rotated with it', async () => {
    const svg = await render('y-axis "a<br>b"');
    const text = /<g class="label"[^>]*>(<text[^>]*>)/.exec(svg)![1]!;
    expect(text).toMatch(/transform="translate\(5,[\d.]+\) rotate\(-90\)"/);
    expect(text).toContain('text-anchor="start"');
    expect(text).not.toContain('dominant-baseline');
  });
});

describe('multi-line labels grow away from the square (D224, D225)', () => {
  /** px, from `tableMeasurer` at the default font: 20px titles, 16px axis labels. */
  const TITLE = { ascent: 18.1, line: 23 };
  const AXIS = { ascent: 14.48, line: 18.4 };
  const viewBox = (svg: string): number[] =>
    /viewBox="([^"]*)"/.exec(svg)![1]!.split(' ').map(Number);
  /** The square's top and left: the corner of quadrant 2. */
  const square = (svg: string) => {
    const [, x, y] = /data-id="quadrant-2"><rect x="([\d.]+)" y="([\d.]+)"/.exec(svg)!;
    return { left: Number(x), top: Number(y) };
  };
  /**
   * The lines of the label drawn in the group `id`, each as the band [from, to] it takes across
   * its baseline direction, in the chart's frame: y for a level label, x for a label turned -90°
   * (its local y runs along the chart's x).
   */
  const lines = (svg: string, id: string, m: { ascent: number; line: number }) => {
    const g = new RegExp(`data-id="${id}"[^>]*>(<text[\\s\\S]*?</text>)`).exec(svg)![1]!;
    const [, tx, ty, r] = /translate\(([-\d.]+),([-\d.]+)\) rotate\(([-\d.]+)\)/.exec(g)!;
    const at = Number(r) === -90 ? Number(tx) : Number(ty);
    const baselines = [...g.matchAll(/<tspan [^>]*y="([-\d.]+)"/g)].map((x) => Number(x[1]));
    // A plain label is one `<text>` hung from its anchor, less its own `y`.
    if (baselines.length === 0 && g.includes('dominant-baseline="hanging"')) {
      const top = at + Number(/^<text x="0" y="([-\d.]+)"/.exec(g)![1]);
      return [[top, top + m.line] as const];
    }
    return baselines.map((b) => [at + b - m.ascent, at + b - m.ascent + m.line] as const);
  };
  const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(0.01);

  it.each([2, 3])(
    'a %i-line title: earlier lines above, the last where one line sat',
    async (n) => {
      const text = Array.from({ length: n }, (_, i) => `Line ${i + 1}`).join('<br>');
      const svg = await render(`title ${text}`);
      const got = lines(svg, 'title', TITLE);
      expect(got).toHaveLength(n);
      // v12's one line: top at titlePadding (10).
      close(got[n - 1]![0], 10);
      close(got[0]![0], 10 - TITLE.line * (n - 1));
      expect(got[n - 1]![1]).toBeLessThanOrEqual(square(svg).top);
      // The square stays where v12 put it, and the box covers the lines above 0.
      expect(square(svg)).toEqual({ left: 5, top: 45 });
      const [x = 0, y = 0, w = 0, h = 0] = viewBox(svg);
      expect([x, y, w, y + h]).toEqual([0, Math.floor(10 - TITLE.line * (n - 1)), 500, 500]);
    }
  );

  it.each([2, 3])('a %i-line top x-axis grows up, and the title above it', async (n) => {
    const two = (s: string) => Array.from({ length: n }, (_, i) => `${s}${i + 1}`).join('<br>');
    const svg = await render(`title T\nx-axis "${two('L')}" --> "${two('R')}"`);
    const { top } = square(svg);
    // v12's square: quadrantPadding + x-axis band (5 + 16 + 5) + title band (10 + 20 + 10).
    expect(top).toBe(71);
    for (const id of ['x-axis-start', 'x-axis-end']) {
      const got = lines(svg, id, AXIS);
      expect(got).toHaveLength(n);
      // v12's one line: top at titleSpace + xAxisLabelPadding (45).
      close(got[n - 1]![0], 45);
      close(got[0]![0], 45 - AXIS.line * (n - 1));
      expect(got[n - 1]![1]).toBeLessThanOrEqual(top);
      const title = lines(svg, 'title', TITLE);
      expect(title[0]![1]).toBeLessThanOrEqual(got[0]![0]);
    }
    const [, y] = viewBox(svg);
    const titleTop = lines(svg, 'title', TITLE)[0]![0];
    expect(y).toBe(Math.floor(titleTop));
    expect(y).toBeLessThan(0);
  });

  it.each([2, 3])('a %i-line left y-axis grows left, away from the square', async (n) => {
    const two = (s: string) => Array.from({ length: n }, (_, i) => `${s}${i + 1}`).join('<br>');
    const svg = await render(`x-axis Low --> High\ny-axis "${two('B')}" --> "${two('T')}"`);
    const { left, top } = square(svg);
    // v12's square: quadrantPadding + y-axis band (5 + 16 + 5).
    expect([left, top]).toEqual([31, 31]);
    for (const id of ['y-axis-start', 'y-axis-end']) {
      const got = lines(svg, id, AXIS);
      expect(got).toHaveLength(n);
      // v12's one line: from yAxisLabelPadding (5), towards the square.
      close(got[n - 1]![0], 5);
      close(got[0]![0], 5 - AXIS.line * (n - 1));
      expect(got[n - 1]![1]).toBeLessThanOrEqual(left);
    }
    // The x-axis labels stay above the square, clear of the y-axis band.
    for (const id of ['x-axis-start', 'x-axis-end'])
      expect(lines(svg, id, AXIS).at(-1)![1]).toBeLessThanOrEqual(top);
    const [x = 0, , w = 0] = viewBox(svg);
    expect([x, x + w]).toEqual([Math.floor(5 - AXIS.line * (n - 1)), 500]);
  });

  it('breaks a raw newline in a quoted label the same way', async () => {
    const svg = await render('x-axis "L1\nL2" --> R');
    const got = lines(svg, 'x-axis-start', AXIS);
    expect(got).toHaveLength(2);
    close(got[1]![0], 5);
  });

  it('keeps bottom and right labels growing outward as before', async () => {
    const svg = await render(
      'x-axis "L1<br>L2" --> R\ny-axis "B1<br>B2" --> T\nA: [0.5, 0.5]',
      '  quadrantChart:\n    yAxisPosition: right'
    );
    const x = lines(svg, 'x-axis-start', AXIS);
    const y = lines(svg, 'y-axis-start', AXIS);
    close(x[0]![0], 500 - 26 + 5);
    close(y[0]![0], 500 - 26 + 5);
    const [vx, vy, w, h] = viewBox(svg);
    expect([vx, vy]).toEqual([0, 0]);
    expect(w).toBe(Math.ceil(y[1]![1]));
    expect(h).toBe(Math.ceil(x[1]![1]));
  });
});

describe('axis label wrapping (D809)', () => {
  const AXIS_FONT = { family: '"Recursive Variable", arial, sans-serif', size: 16, weight: 400 };
  const AXIS_LINE = { ascent: 14.48, line: 18.4 };
  const TITLE_LINE = { ascent: 18.1, line: 23 };
  const viewBox = (svg: string): number[] =>
    /viewBox="([^"]*)"/.exec(svg)![1]!.split(' ').map(Number);
  const group = (svg: string, id: string): string =>
    new RegExp(`data-id="${id}"[^>]*>(<text[\\s\\S]*?</text>)`).exec(svg)![1]!;
  const translateOf = (g: string): { x: number; y: number } => {
    const [, x, y] = /translate\(([-\d.]+),([-\d.]+)\)/.exec(g)!;
    return { x: Number(x), y: Number(y) };
  };
  /** Text of each line (`<tspan>`s if multi-line, otherwise the `<text>` body). */
  const tspanLines = (g: string): string[] => {
    const spans = [...g.matchAll(/<tspan [^>]*>([^<]*)<\/tspan>/g)].map((m) => m[1]!);
    if (spans.length > 0) return spans;
    return [/>([^<]*)<\/text>/.exec(g)![1]!];
  };
  const squareBounds = (svg: string) => {
    const [, x, y, w, h] =
      /data-id="quadrant-2"><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(
        svg
      )!;
    const left = Number(x);
    const top = Number(y);
    const halfW = Number(w);
    const halfH = Number(h);
    return { left, top, halfW, halfH, right: left + halfW * 2, bottom: top + halfH * 2 };
  };
  const maxWidth = (ls: readonly string[]): number =>
    Math.max(...ls.map((l) => tableMeasurer.width(l, AXIS_FONT, 0)));
  interface Box2D {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
  }
  const boxesIntersect = (a: Box2D, b: Box2D): boolean =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  /** 2D chart-frame bounding box of a centred wrapped axis label (rotated -90° when on y-axis). */
  const axisBox2D = (g: string, axis: 'x' | 'y'): Box2D => {
    const pos = translateOf(g);
    const w = maxWidth(tspanLines(g));
    const baselines = [...g.matchAll(/<tspan [^>]*y="([-\d.]+)"/g)].map((m) => Number(m[1]));
    const first = baselines[0]! - AXIS_LINE.ascent;
    const last = baselines.at(-1)! - AXIS_LINE.ascent + AXIS_LINE.line;
    return axis === 'x'
      ? { left: pos.x - w / 2, right: pos.x + w / 2, top: pos.y + first, bottom: pos.y + last }
      : { left: pos.x + first, right: pos.x + last, top: pos.y - w / 2, bottom: pos.y + w / 2 };
  };

  it('wraps long x-axis labels on both ends within 90% of their half without overlapping', async () => {
    const svg = await render(
      [
        'x-axis A very long left axis label that goes on and on --> A very long right axis label that also goes on',
        'y-axis Low --> High',
      ].join('\n')
    );
    const sq = squareBounds(svg);
    const limit = sq.halfW * 0.9;
    const startG = group(svg, 'x-axis-start');
    const endG = group(svg, 'x-axis-end');
    const startLines = tspanLines(startG);
    const endLines = tspanLines(endG);
    expect(startLines.length).toBeGreaterThan(1);
    expect(endLines.length).toBeGreaterThan(1);
    const startW = maxWidth(startLines);
    const endW = maxWidth(endLines);
    expect(startW).toBeLessThanOrEqual(limit);
    expect(endW).toBeLessThanOrEqual(limit);
    const startBox = axisBox2D(startG, 'x');
    const endBox = axisBox2D(endG, 'x');
    expect(startBox.left).toBeGreaterThanOrEqual(sq.left);
    expect(startBox.right).toBeLessThan(endBox.left);
    expect(endBox.right).toBeLessThanOrEqual(sq.right);
    expect(startBox.bottom).toBeLessThanOrEqual(sq.top);
    expect(endBox.bottom).toBeLessThanOrEqual(sq.top);
    expect(boxesIntersect(startBox, endBox)).toBe(false);
  });

  it('wraps long rotated y-axis labels on both ends within 90% of their half without overlapping', async () => {
    const svg = await render(
      [
        'x-axis Low --> High',
        'y-axis A very long bottom axis label that goes on and on --> A very long top axis label that also goes on',
      ].join('\n')
    );
    const sq = squareBounds(svg);
    const limit = sq.halfH * 0.9;
    const startG = group(svg, 'y-axis-start');
    const endG = group(svg, 'y-axis-end');
    const startLines = tspanLines(startG);
    const endLines = tspanLines(endG);
    expect(startLines.length).toBeGreaterThan(1);
    expect(endLines.length).toBeGreaterThan(1);
    const startW = maxWidth(startLines);
    const endW = maxWidth(endLines);
    expect(startW).toBeLessThanOrEqual(limit);
    expect(endW).toBeLessThanOrEqual(limit);
    // Rotated -90°: start is in the bottom half, end is in the top half.
    const startBox = axisBox2D(startG, 'y');
    const endBox = axisBox2D(endG, 'y');
    expect(endBox.top).toBeGreaterThanOrEqual(sq.top);
    expect(endBox.bottom).toBeLessThan(startBox.top);
    expect(startBox.bottom).toBeLessThanOrEqual(sq.bottom);
    expect(startBox.right).toBeLessThanOrEqual(sq.left);
    expect(endBox.right).toBeLessThanOrEqual(sq.left);
    expect(boxesIntersect(startBox, endBox)).toBe(false);
  });

  it('wraps a lone start axis label at 90% of the full side instead of half', async () => {
    // ~290 px wide: exceeds 90% of half (208.8 px) but fits inside 90% of full side (417.6 px).
    const medium = 'Medium label wider than half a side';
    expect(tableMeasurer.width(medium, AXIS_FONT, 0)).toBeGreaterThan(208.8);
    expect(tableMeasurer.width(medium, AXIS_FONT, 0)).toBeLessThan(417.6);
    const fitsSvg = await render(`x-axis ${medium}\ny-axis ${medium}`);
    expect(group(fitsSvg, 'x-axis-start')).not.toContain('<tspan');
    expect(group(fitsSvg, 'y-axis-start')).not.toContain('<tspan');
    expect(viewBox(fitsSvg)).toEqual([0, 0, 500, 500]);

    // Wider than 90% of full side (417.6 px): wraps within 90% of the full side.
    const long =
      'A lone start axis label that keeps going well past ninety percent of the full side length';
    const wrapSvg = await render(`x-axis ${long}\ny-axis ${long}`);
    const sq = squareBounds(wrapSvg);
    const xG = group(wrapSvg, 'x-axis-start');
    const yG = group(wrapSvg, 'y-axis-start');
    const xLines = tspanLines(xG);
    const yLines = tspanLines(yG);
    expect(xLines.length).toBeGreaterThan(1);
    expect(yLines.length).toBeGreaterThan(1);
    expect(xG).toContain('text-anchor="start"');
    expect(yG).toContain('text-anchor="start"');
    expect(maxWidth(xLines)).toBeLessThanOrEqual(sq.halfW * 2 * 0.9);
    expect(maxWidth(yLines)).toBeLessThanOrEqual(sq.halfH * 2 * 0.9);
  });

  it('breaks an unbroken word wider than the wrap width between characters (D765)', async () => {
    const word = 'w'.repeat(40);
    const svg = await render(`x-axis ${word} --> R\ny-axis ${word} --> T`);
    const sq = squareBounds(svg);
    const xLines = tspanLines(group(svg, 'x-axis-start'));
    const yLines = tspanLines(group(svg, 'y-axis-start'));
    expect(xLines.length).toBeGreaterThan(1);
    expect(yLines.length).toBeGreaterThan(1);
    expect(xLines.join('')).toBe(word);
    expect(yLines.join('')).toBe(word);
    expect(maxWidth(xLines)).toBeLessThanOrEqual(sq.halfW * 0.9);
    expect(maxWidth(yLines)).toBeLessThanOrEqual(sq.halfH * 0.9);
  });

  it('lifts wrapped top/left axis labels away from the square and expands the viewBox (D224)', async () => {
    const long = 'A very long axis label that wraps across multiple lines';
    const topLeft = await render(`title T\nx-axis ${long} --> R\ny-axis ${long} --> T`);
    const sq = squareBounds(topLeft);
    const [vx, vy, vw, vh] = viewBox(topLeft);
    expect(vx).toBeLessThan(0);
    expect(vy).toBeLessThan(0);
    expect(vx! + vw!).toBe(500);
    expect(vy! + vh!).toBe(500);

    // Top x-axis last line stays at v12's band (45), title lifts above its first line.
    const xG = group(topLeft, 'x-axis-start');
    const xAt = translateOf(xG).y;
    const xBaselines = [...xG.matchAll(/<tspan [^>]*y="([-\d.]+)"/g)].map((m) => Number(m[1]));
    expect(xBaselines.length).toBeGreaterThan(1);
    const xFirstTop = xAt + xBaselines[0]! - AXIS_LINE.ascent;
    const xLastTop = xAt + xBaselines.at(-1)! - AXIS_LINE.ascent;
    expect(Math.abs(xLastTop - 45)).toBeLessThan(0.01);
    expect(xLastTop + AXIS_LINE.line).toBeLessThanOrEqual(sq.top);

    const titleG = group(topLeft, 'title');
    const titleTop = translateOf(titleG).y + Number(/^<text x="0" y="([-\d.]+)"/.exec(titleG)![1]);
    expect(titleTop + TITLE_LINE.line).toBeLessThanOrEqual(xFirstTop);
    expect(vy).toBe(Math.floor(titleTop));

    // Left y-axis last line stays at yAxisLabelPadding (5), extra lines grow left.
    const yG = group(topLeft, 'y-axis-start');
    const yAt = translateOf(yG).x;
    const yBaselines = [...yG.matchAll(/<tspan [^>]*y="([-\d.]+)"/g)].map((m) => Number(m[1]));
    expect(yBaselines.length).toBeGreaterThan(1);
    const yFirstLeft = yAt + yBaselines[0]! - AXIS_LINE.ascent;
    const yLastLeft = yAt + yBaselines.at(-1)! - AXIS_LINE.ascent;
    expect(Math.abs(yLastLeft - 5)).toBeLessThan(0.01);
    expect(yLastLeft + AXIS_LINE.line).toBeLessThanOrEqual(sq.left);
    expect(vx).toBe(Math.floor(yFirstLeft));

    // Bottom x-axis (with a point) and right y-axis grow outward past 500.
    const bottomRight = await render(
      `x-axis ${long} --> R\ny-axis ${long} --> T\nA: [0.5, 0.5]`,
      '  quadrantChart:\n    yAxisPosition: right'
    );
    const [bx, by, bw, bh] = viewBox(bottomRight);
    expect([bx, by]).toEqual([0, 0]);
    expect(bw).toBeGreaterThan(500);
    expect(bh).toBeGreaterThan(500);
  });

  it('keeps axis and quadrant labels that already fit byte-identical to unwrapped rendering', async () => {
    const unwrapped = deterministicApi();
    const stripWrap: ExtensionPlugin = {
      id: 'strip-wrap',
      postLayout(l) {
        if (l.kind !== 'custom') return l;
        const ql = l.layout as QuadrantLayout;
        return {
          ...l,
          layout: {
            ...ql,
            quadrants: ql.quadrants.map((q) => {
              const { wrapWidth: _, ...text } = q.text;
              return { ...q, text };
            }),
            axisLabels: ql.axisLabels.map((a) => {
              const { wrapWidth: _, ...text } = a.text;
              return { ...a, text };
            }),
          },
        };
      },
    };
    await unwrapped.registerPlugins([stripWrap]);

    for (const src of [
      CHART,
      'x-axis Medium label wider than half a side\ny-axis Engagement\nquadrant-1 Short Q1\nquadrant-2 Short Q2',
    ]) {
      const got = await render(src);
      const expected = await render(src, '', unwrapped);
      expect(got).toBe(expected);
      expect(viewBox(got)).toEqual([0, 0, 500, 500]);
    }
    const svg = await render(CHART);
    for (const id of ['x-axis-start', 'x-axis-end', 'y-axis-start', 'y-axis-end']) {
      const g = group(svg, id);
      expect(g, id).not.toContain('<tspan');
      expect(g, id).toContain('dominant-baseline="hanging"');
    }
    for (const n of [1, 2, 3, 4]) {
      const qText = new RegExp(
        `data-id="quadrant-${n}"[^>]*><rect[^>]*/>(<text[\\s\\S]*?</text>)`
      ).exec(svg)![1]!;
      expect(qText, `quadrant-${n}`).not.toContain('<tspan');
      expect(qText, `quadrant-${n}`).toContain('dominant-baseline="hanging"');
    }
  });
});

describe('quadrant label wrapping (D809)', () => {
  const QUADRANT_FONT = {
    family: '"Recursive Variable", arial, sans-serif',
    size: 16,
    weight: 400,
  };
  const QUADRANT_LINE = { ascent: 14.48, line: 18.4 };
  const quadrantParts = (svg: string, n: 1 | 2 | 3 | 4) => {
    const m = new RegExp(
      `data-id="quadrant-${n}"[^>]*><rect x="([\\d.]+)" y="([\\d.]+)" width="([\\d.]+)" height="([\\d.]+)"[^>]*/>(<text[\\s\\S]*?</text>)`
    ).exec(svg)!;
    const text = m[5]!;
    const [, tx, ty] = /translate\(([-\d.]+),([-\d.]+)\)/.exec(text)!;
    const spans = [...text.matchAll(/<tspan [^>]*y="([-\d.]+)"[^>]*>([^<]*)<\/tspan>/g)];
    return {
      rect: { x: Number(m[1]), y: Number(m[2]), width: Number(m[3]), height: Number(m[4]) },
      anchor: { x: Number(tx), y: Number(ty) },
      text,
      baselines: spans.map((s) => Number(s[1])),
      lines: spans.length > 0 ? spans.map((s) => s[2]!) : [/>([^<]*)<\/text>/.exec(text)![1]!],
    };
  };
  const maxWidth = (ls: readonly string[]): number =>
    Math.max(...ls.map((l) => tableMeasurer.width(l, QUADRANT_FONT, 0)));

  it('wraps long quadrant labels within 90% of their quadrant width so they stay inside their quadrant', async () => {
    const svg = await render(
      [
        'x-axis Low --> High',
        'y-axis Low --> High',
        'quadrant-1 A long quadrant one label that probably overflows into its neighbour',
        'quadrant-2 Another long quadrant two label that should stay inside quadrant two',
      ].join('\n')
    );
    for (const n of [1, 2] as const) {
      const q = quadrantParts(svg, n);
      const limit = q.rect.width * 0.9;
      expect(q.lines.length, `quadrant-${n}`).toBeGreaterThan(1);
      const w = maxWidth(q.lines);
      expect(w, `quadrant-${n}`).toBeLessThanOrEqual(limit);
      expect(q.anchor.x - w / 2, `quadrant-${n} left`).toBeGreaterThanOrEqual(q.rect.x);
      expect(q.anchor.x + w / 2, `quadrant-${n} right`).toBeLessThanOrEqual(
        q.rect.x + q.rect.width
      );
      const firstTop = q.anchor.y + q.baselines[0]! - QUADRANT_LINE.ascent;
      const lastBottom =
        q.anchor.y + q.baselines.at(-1)! - QUADRANT_LINE.ascent + QUADRANT_LINE.line;
      expect(firstTop, `quadrant-${n} top`).toBeGreaterThanOrEqual(q.rect.y);
      expect(lastBottom, `quadrant-${n} bottom`).toBeLessThanOrEqual(q.rect.y + q.rect.height);
    }
    const q1 = quadrantParts(svg, 1);
    const q2 = quadrantParts(svg, 2);
    expect(q2.anchor.x + maxWidth(q2.lines) / 2).toBeLessThan(q1.anchor.x - maxWidth(q1.lines) / 2);
  });

  it('hangs wrapped quadrant labels from top padding and grows downward when points are present', async () => {
    const svg = await render(
      [
        'quadrant-1 A long quadrant one label that wraps downward from the top padding',
        'A: [0.5, 0.5]',
      ].join('\n')
    );
    const q = quadrantParts(svg, 1);
    expect(q.lines.length).toBeGreaterThan(1);
    // Default quadrantTextTopPadding is 5.
    const firstTop = q.anchor.y + q.baselines[0]! - QUADRANT_LINE.ascent;
    const lastTop = q.anchor.y + q.baselines.at(-1)! - QUADRANT_LINE.ascent;
    expect(Math.abs(firstTop - (q.rect.y + 5))).toBeLessThan(0.01);
    expect(lastTop).toBeGreaterThan(firstTop);
    for (let i = 1; i < q.baselines.length; i++)
      expect(q.baselines[i]!).toBeGreaterThan(q.baselines[i - 1]!);
    expect(lastTop + QUADRANT_LINE.line).toBeLessThan(q.rect.y + q.rect.height / 2);
  });

  it('keeps wrapped quadrant labels vertically centred in their quadrant when no points are present', async () => {
    const svg = await render(
      [
        'x-axis Low --> High',
        'y-axis Low --> High',
        'quadrant-1 A long quadrant one label that wraps while staying vertically centred',
      ].join('\n')
    );
    const q = quadrantParts(svg, 1);
    expect(q.lines.length).toBeGreaterThan(1);
    const firstTop = q.anchor.y + q.baselines[0]! - QUADRANT_LINE.ascent;
    const lastBottom = q.anchor.y + q.baselines.at(-1)! - QUADRANT_LINE.ascent + QUADRANT_LINE.line;
    const midY = (firstTop + lastBottom) / 2;
    expect(Math.abs(midY - (q.rect.y + q.rect.height / 2))).toBeLessThan(0.01);
    expect(firstTop).toBeGreaterThan(q.rect.y);
    expect(lastBottom).toBeLessThan(q.rect.y + q.rect.height);
  });

  it('breaks an unbroken word wider than 90% of the quadrant width between characters (D765)', async () => {
    const word = 'w'.repeat(40);
    const svg = await render(`quadrant-1 ${word}\nquadrant-2 Short`);
    const q = quadrantParts(svg, 1);
    expect(q.lines.length).toBeGreaterThan(1);
    expect(q.lines.join('')).toBe(word);
    expect(maxWidth(q.lines)).toBeLessThanOrEqual(q.rect.width * 0.9);
  });
});

describe('labels hook (D178, D225)', () => {
  it('lists every text the renderer lays out, as written', () => {
    const { model } = parseQuadrant(`quadrantChart\n${CHART}\n"$$x^2$$": [0.1, 0.1]`);
    expect(quadrant.labels(model)).toEqual([
      'Reach and engagement',
      'We should expand',
      'Need to promote',
      'Re-evaluate',
      'May be improved',
      'Low Reach',
      'High Reach',
      'Low Engagement',
      'High Engagement',
      'Campaign A',
      'Campaign B',
      '$$x^2$$',
    ]);
  });
});

describe('colours', () => {
  it('reads every colour from the quadrant theme variables (D152)', async () => {
    const svg = await render(CHART);
    for (const alias of [
      'q1f',
      'q2f',
      'q3f',
      'q4f',
      'q1t',
      'q4t',
      'qeb',
      'qib',
      'qpf',
      'qpt',
      'qxt',
      'qyt',
      'qtf',
    ])
      expect(svg, alias).toContain(`"var(--_${alias})"`);
  });

  it('declares only the aliases it draws with', async () => {
    const svg = await render('');
    expect(svg).toContain('--_q1f:');
    for (const unused of ['q1t', 'qpf', 'qpt', 'qxt', 'qyt', 'qtf'])
      expect(svg).not.toContain(`--_${unused}:`);
  });

  it('paints points with quadrantPointFill, textColor by default (D231)', async () => {
    const lit = async (vars: string): Promise<string> =>
      render('A: [0.5, 0.5]', `  theme: classic${vars}`, literal);
    const circle = (svg: string): string => /<circle[^>]*>/.exec(svg)?.[0] ?? '';
    const plain = await lit('');
    expect(circle(plain)).toContain('fill="#333333"');
    const set = await lit('\n  themeVariables:\n    quadrantPointFill: "#0149ff"');
    expect(circle(set)).toContain('fill="#0149ff"');
    // v12's default stroke was the NaN point fill, which browsers ignore: no ring.
    expect(circle(set)).not.toContain('stroke=');
  });

  it('writes inline and class paints as attributes, with the # v12 left out (D235)', async () => {
    const svg = await render(
      [
        'classDef c color: 00ff00, stroke-color: #0000ff, stroke-width: 3px, radius: 9',
        'A: [0.2, 0.2] color: ff0000',
        'B:::c: [0.6, 0.6]',
      ].join('\n')
    );
    const a = /<g class="data-point" data-id="A"[^>]*><circle[^>]*>/.exec(svg)![0];
    expect(a).toContain('fill="#ff0000"');
    expect(a).not.toContain('stroke=');
    const b = /<g class="data-point" data-id="B"[^>]*><circle[^>]*>/.exec(svg)![0];
    expect(b).toContain('fill="#00ff00"');
    expect(b).toContain('stroke="#0000ff"');
    expect(b).toContain('stroke-width="3"');
    expect(b).toContain('r="9"');
  });

  it('draws a stroke only where a stroke colour is set (v12 drew no default ring)', async () => {
    const ring = (svg: string): string => /<circle[^>]*>/.exec(svg)![0];
    const width = ring(await render('A: [0.5, 0.5] stroke-width: 4px'));
    expect(width).not.toContain('stroke=');
    const both = ring(await render('A: [0.5, 0.5] stroke-width: 4px, stroke-color: #00ff00'));
    expect(both).toContain('stroke="#00ff00"');
    expect(both).toContain('stroke-width="4"');
    const cls = ring(await render('classDef c stroke-color: #0000ff\nA:::c: [0.5, 0.5]'));
    expect(cls).toContain('stroke="#0000ff"');
  });

  it('draws every family plain: no gradient, shadow or palette (D227)', async () => {
    for (const theme of ['classic', 'redux', 'redux-color', 'neo', 'neo-dark', 'default', 'dark']) {
      const svg = await render(CHART, `  theme: ${theme}`);
      expect(svg, theme).not.toMatch(/url\(#|filter=|<defs|data-color-id|<linearGradient/);
    }
  });

  it('takes the fixture theme variables', async () => {
    const vars =
      '  themeVariables:\n    quadrant1Fill: "#b4dcff"\n    quadrantTitleFill: "#00ea19"';
    const svg = await render(CHART, vars, literal);
    expect(svg).toContain('fill="#b4dcff"');
    expect(svg).toContain('fill="#00ea19"');
  });
});

describe('bounding box (D224)', () => {
  const viewBox = (svg: string): number[] =>
    /viewBox="([^"]*)"/.exec(svg)![1]!.split(' ').map(Number);

  it("is v12's 0 0 chartWidth chartHeight when everything fits", async () => {
    expect(viewBox(await render(CHART))).toEqual([0, 0, 500, 500]);
    // At 400×300, CHART's "Low/High Engagement" exceed 90% of half the 224 px y-axis and wrap (D809),
    // so use labels that fit inside the smaller chart's halves.
    const small = await render(
      'title T\nx-axis Low --> High\ny-axis Low --> High\nA: [0.5, 0.5]',
      '  quadrantChart:\n    chartWidth: 400\n    chartHeight: 300'
    );
    expect(viewBox(small)).toEqual([0, 0, 400, 300]);
    expect(small).toContain('max-width:400px');
  });

  it('grows over a point label v12 let run off the chart', async () => {
    const name = 'A point label far too long to fit at the right edge';
    const svg = await render(`${name}: [1, 0.5]`);
    const [x, y, w, h] = viewBox(svg);
    const font = { family: '"Recursive Variable", arial, sans-serif', size: 12, weight: 400 };
    const half = tableMeasurer.width(name, font, 0) / 2;
    // The point is at the square's right edge, chartWidth - quadrantPadding = 495.
    expect(x).toBe(0);
    expect(y).toBe(0);
    expect(w).toBe(Math.ceil(495 + half));
    expect(h).toBe(500);
    expect(svg).toContain(`max-width:${w}px`);
  });

  it('covers a stroked point at the corner, half its stroke outside the circle', async () => {
    const svg = await render('A: [1, 1] radius: 5, stroke-width: 20px, stroke-color: #ff0000');
    // The point sits at (495, 5): radius 5 plus half of the 20px stroke reaches 15 out.
    expect(viewBox(svg)).toEqual([0, -10, 510, 510]);
    // A stroke width with no stroke colour draws no stroke, so it adds nothing.
    expect(viewBox(await render('A: [1, 1] radius: 5, stroke-width: 20px'))).toEqual([
      0, 0, 500, 500,
    ]);
  });

  it('grows left over a label that starts before 0', async () => {
    const name = 'Another label much too long for the left edge';
    const [x = 0, , w = 0] = viewBox(await render(`${name}: [0, 0.5]`));
    expect(x).toBeLessThan(0);
    expect(x + w).toBe(500);
  });

  it('writes the grown size as width and height without useMaxWidth', async () => {
    const svg = await render(
      'A point label far too long to fit at the right edge: [1, 0.5]',
      '  quadrantChart:\n    useMaxWidth: false'
    );
    const [, , w, h] = viewBox(svg);
    expect(svg).toContain(`width="${w}" height="${h}"`);
  });
});

describe('formats and warnings', () => {
  it("throws UnsupportedFormatError for format: 'ascii' (D216)", async () => {
    const e = await api.render('q', 'quadrantChart\nA: [0.5, 0.5]', { format: 'ascii' }).then(
      () => undefined,
      (x: unknown) => x
    );
    expect(e).toBeInstanceOf(UnsupportedFormatError);
  });

  it('leaves out a point that is not in [0, 1], with one warning (D226)', async () => {
    const r = await api.render('q', 'quadrantChart\nA: [0x5, 0.5]\nB: [0.5, 0.5]');
    expect(r.svg).not.toContain('data-id="A"');
    expect(r.svg).toContain('data-id="B"');
    expect(r.warnings.map((w) => w.code)).toEqual(['QUADRANT_POINT_INVALID']);
  });

  it('shows a front-matter title unless the text has one (D218)', async () => {
    const fm = (await api.render('q', '---\ntitle: From front matter\n---\nquadrantChart\n')).svg;
    expect(fm).toContain('>From front matter</text>');
    expect(fm).toContain('<g class="title" data-id="title">');
    const both = (await api.render('q', '---\ntitle: FM\n---\nquadrantChart\ntitle In text')).svg;
    expect(both).toContain('>In text</text>');
    expect(both).not.toContain('>FM<');
  });
});

describe('style keys named like Object.prototype members', () => {
  it('fail as SYNTAX with one diagnostic per bad style, not INTERNAL', async () => {
    for (const [src, codes] of [
      ['A: [0.5, 0.5] constructor: 5', ['QUADRANT_STYLE_UNKNOWN']],
      ['classDef c toString: 1', ['QUADRANT_STYLE_UNKNOWN']],
      ['A: [0.5, 0.5] valueOf: 1, radius: 3, toString: 2', Array(2).fill('QUADRANT_STYLE_UNKNOWN')],
      ['A: [0.5, 0.5] __proto__: 1', ['UNEXPECTED']],
    ] as const) {
      const e = await api.render('q', `quadrantChart\n${src}`).then(
        () => undefined,
        (x: unknown) => x
      );
      expect(e, src).toBeInstanceOf(MermaidError);
      const err = e as MermaidError;
      expect([err.code, err.diagnostics.map((d) => d.code)], src).toEqual(['SYNTAX', codes]);
    }
  });
});

describe('config values (D226)', () => {
  const directive = async (section: Record<string, unknown>, body = 'A: [0.5, 0.5]') =>
    api.render(
      'q',
      `%%{init: ${JSON.stringify({ quadrantChart: section })}}%%\nquadrantChart\n${body}`
    );
  const viewBox = (svg: string): number[] =>
    /viewBox="([^"]*)"/.exec(svg)![1]!.split(' ').map(Number);

  it('reads a numeric string as its number, as v12 drew it', async () => {
    const r = await directive({ pointRadius: '7' });
    expect(r.svg).toContain('r="7"');
    expect(viewBox(r.svg)).toEqual([0, 0, 500, 500]);
    expect(r.warnings).toEqual([]);
    const title = 'title T\nA: [0.5, 0.5]';
    const asString = await directive({ titleFontSize: '20', chartWidth: '400' }, title);
    const asNumber = await directive({ titleFontSize: 20, chartWidth: 400 }, title);
    expect(asString.svg).toBe(asNumber.svg);
    expect(asString.warnings).toEqual([]);
  });

  it('falls back to the default for a value that is no number, with one warning per key', async () => {
    const plain = await directive({});
    const r = await directive({ pointRadius: 'big', titleFontSize: 'huge' });
    expect(r.svg).toBe(plain.svg);
    expect(r.svg).not.toContain('NaN');
    expect(r.warnings.map((w) => w.code)).toEqual([
      'QUADRANT_CONFIG_INVALID',
      'QUADRANT_CONFIG_INVALID',
    ]);
    expect(r.warnings.map((w) => w.message).sort()).toEqual([
      'quadrantChart.pointRadius is "big", not a number of 0 or more; using the default 5',
      'quadrantChart.titleFontSize is "huge", not a number of 0 or more; using the default 20',
    ]);
    for (const bad of [-3, '', true, [1], { a: 1 }]) {
      const b = await directive({ pointRadius: bad });
      expect(b.svg, JSON.stringify(bad)).toBe(plain.svg);
      expect(
        b.warnings.map((w) => w.code),
        JSON.stringify(bad)
      ).toEqual(['QUADRANT_CONFIG_INVALID']);
    }
  });

  it('falls back to the default axis side for a value that is no side', async () => {
    const axes = 'x-axis Low --> High\ny-axis Down --> Up';
    const plain = await directive({}, axes);
    const r = await directive({ xAxisPosition: 'middle', yAxisPosition: 7 }, axes);
    expect(r.svg).toBe(plain.svg);
    expect(r.warnings.map((w) => w.code)).toEqual([
      'QUADRANT_CONFIG_INVALID',
      'QUADRANT_CONFIG_INVALID',
    ]);
    expect(r.warnings.map((w) => w.message).join(' ')).toMatch(/xAxisPosition[\s\S]*yAxisPosition/);
    const set = await directive({ xAxisPosition: 'bottom', yAxisPosition: 'right' }, axes);
    expect(set.svg).not.toBe(plain.svg);
    expect(set.warnings).toEqual([]);
  });
});
