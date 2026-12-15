// cspell:words squarify squarified
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { inlineSpans, markMonotone, type Measurer } from '@mermaid-js/core/text';
import type { Theme } from '@mermaid-js/core/theme';
import { treemapTestTheme } from '../test-context.ts';
import type { TreemapNode } from '../model.ts';
import { context, halfEm, leaf, model, section } from './fixtures.ts';
import { layoutTreemap } from './index.ts';

// Positions worked by hand from v12's renderer.ts and d3-hierarchy's squarify (the oracle
// comparison over the corpus is packages/conformance/src/treemap/layout-d3.spec.ts).
let theme: Theme;
beforeAll(async () => {
  theme = await treemapTestTheme();
});

describe('layoutTreemap', () => {
  it('fills the padded canvas with one leaf', () => {
    const l = layoutTreemap(model([leaf('a', 1)]), context(theme));
    expect([l.width, l.height, l.titleBand]).toEqual([1000, 400, 0]);
    expect(l.sections).toEqual([]);
    expect(l.leaves.map((x) => x.box)).toEqual([{ x: 10, y: 35, width: 980, height: 355 }]);
  });

  it('squarifies two leaves, rounding each edge', () => {
    // Row [3] sliced to x = 5 + 990·3/4 = 747.5, then [1]; each inset by 5 and rounded.
    const l = layoutTreemap(model([leaf('b', 1), leaf('a', 3)]), context(theme));
    expect(l.leaves.map((x) => [x.node.name, x.box])).toEqual([
      ['a', { x: 10, y: 35, width: 733, height: 355 }],
      ['b', { x: 753, y: 35, width: 237, height: 355 }],
    ]);
  });

  it('moves everything down by the title band, and uses v12 960 × 500 for a 0 size', () => {
    const l = layoutTreemap(
      model([leaf('a', 1)], { title: 'T' }),
      context(theme, { nodeWidth: 0, nodeHeight: 0 })
    );
    expect([l.width, l.height, l.titleBand]).toEqual([960, 500, 30]);
    expect(l.leaves[0]!.box).toEqual({ x: 10, y: 65, width: 940, height: 455 });
    expect(l.title).toMatchObject({ text: 'T', x: 480, y: 15, anchor: 'middle' });
    expect(l.title!.font.size).toBe(14);
  });

  it('measures the title at treemapTitleFontSize (D407)', async () => {
    const big = await treemapTestTheme('default', { treemap: { titleFontSize: 30 } });
    const l = layoutTreemap(model([leaf('a', 1)], { title: 'Title' }), context(big));
    expect(l.title!.font.size).toBe(30);
    // Half an em per character: five characters at 30 px, centred on 500.
    expect(l.title!.box).toEqual({ x: 462.5, y: 0, width: 75, height: 30 });
  });

  it('places a section header label and its value', () => {
    const l = layoutTreemap(model([section('Section name', leaf('x', 1))]), context(theme));
    const s = l.sections[0]!;
    expect([s.index, s.depth, s.value, s.box]).toEqual([
      1,
      1,
      1,
      { x: 10, y: 35, width: 980, height: 355 },
    ]);
    expect(s.header).toEqual({ x: 10, y: 35, width: 980, height: 25 });
    expect(s.label).toMatchObject({ text: 'Section name', x: 16, y: 47.5, anchor: 'start' });
    expect(s.label!.font).toMatchObject({ size: 12, weight: 700 });
    expect(s.label!.box).toEqual({ x: 16, y: 41.5, width: 72, height: 12 });
    expect(s.valueText).toMatchObject({ text: '1', x: 980, anchor: 'end' });
    expect(s.valueText!.box).toEqual({ x: 975, y: 42.5, width: 5, height: 10 });
    // The leaf: inside the section's margins, label 38 px, value round(38·0.6) = 23 px below it.
    const x = l.leaves[0]!;
    expect(x.box).toEqual({ x: 20, y: 70, width: 960, height: 310 });
    expect(x.label).toMatchObject({ text: 'x', x: 500, y: 225 });
    expect(x.label!.font.size).toBe(38);
    expect(x.valueText).toMatchObject({ text: '1', y: 70 + 155 + 19 + 2, baseline: 'hanging' });
    expect(x.valueText!.font.size).toBe(23);
  });

  it('truncates a header label with ..., or hides it', () => {
    const one = (config: Record<string, unknown>) =>
      layoutTreemap(model([section('Section name', leaf('x', 1))]), context(theme, config))
        .sections[0]!;
    // 40 px wide, no value: room for 28 px, so one character and ... (4 × 6 px).
    expect(one({ nodeWidth: 6, showValues: false }).label?.text).toBe('S...');
    // With a value v12 leaves at least 15 px: not even ... (18 px) fits.
    expect(one({ nodeWidth: 6 }).label).toBeUndefined();
  });

  it('shrinks a leaf label 1 px at a time to its width, and hides it in a small box', () => {
    // 80 px wide, 72 px available: 10 characters fit at 14 px (70 px).
    const fit = layoutTreemap(model([leaf('abcdefghij', 1)]), context(theme, { nodeWidth: 10 }));
    expect(fit.leaves[0]!.label!.font.size).toBe(14);
    expect(fit.leaves[0]!.valueText!.font.size).toBe(8);
    const tiny = layoutTreemap(model([leaf('abcdefghij', 1)]), context(theme, { nodeWidth: 3 }));
    expect(tiny.leaves[0]!.label).toBeUndefined();
    expect(tiny.leaves[0]!.valueText).toBeUndefined();
  });

  it('takes a class font-size as the label start', () => {
    const l = layoutTreemap(
      model([leaf('a', 1, 'big')], {
        classes: [
          { name: 'big', styles: ['font-size:20.7px'], textStyles: [], astId: 'classDef:big' },
        ],
      }),
      context(theme)
    );
    expect(l.leaves[0]!.label!.font.size).toBe(20);
  });

  it('gives v12 colour slots: the hidden root first, leaves by parent, labels by name', () => {
    const l = layoutTreemap(
      model([leaf('z', 1), section('s', leaf('a', 5)), section('t', leaf('a', 2))]),
      context(theme)
    );
    expect(l.sections.map((s) => [s.node.name, s.index, s.fill, s.labelColor])).toEqual([
      ['s', 1, 1, 0],
      ['t', 2, 2, 1],
    ]);
    expect(l.leaves.map((x) => [x.colorKey, x.index, x.fill, x.labelColor])).toEqual([
      ['s', 0, 1, 2],
      ['t', 1, 2, 2],
      ['', 2, 0, 3],
    ]);
  });

  describe('section fills cycle through slots 1 to 12, never the root slot 0 (D612, #844)', () => {
    /** `n` sections, each with one leaf, named `S0`…: the hidden root takes slot 0 first. */
    const sections = (n: number): TreemapNode[] =>
      Array.from({ length: n }, (_, i) => section(`S${i}`, leaf(`a${i}`, 1)));
    const cycle = (n: number): number[] => Array.from({ length: n }, (_, i) => (i % 12) + 1);

    it('gives the 13th section slot 1, and its leaf the same; a top-level leaf keeps 0 (D404)', () => {
      const l = layoutTreemap(model([...sections(13), leaf('top', 1)]), context(theme));
      expect(l.sections.map((s) => s.fill)).toEqual(cycle(13));
      expect(l.sections[12]).toMatchObject({ colorKey: 'S12', fill: 1 });
      expect(l.leaves.find((x) => x.node.name === 'a12')!.fill).toBe(1);
      expect(l.leaves.find((x) => x.node.name === 'top')).toMatchObject({ colorKey: '', fill: 0 });
    });

    it('cycles 26 sections twice round 1 to 12, then 1 and 2', () => {
      const l = layoutTreemap(model(sections(26)), context(theme));
      expect(l.sections.map((s) => s.fill)).toEqual(cycle(26));
      expect(l.leaves.map((x) => x.fill)).not.toContain(0);
    });

    it('counts a nested section as the 13th name: 12 top-level sections and one nested', () => {
      const roots = [section('S0', section('Sub', leaf('x', 1))), ...sections(12).slice(1)];
      const l = layoutTreemap(model(roots), context(theme));
      // Breadth first: the root, S0…S11 (slots 1…12), then Sub, the 13th name.
      expect(l.sections.map((s) => [s.node.name, s.fill])).toEqual([
        ...Array.from({ length: 12 }, (_, i) => [`S${i}`, i + 1]),
        ['Sub', 1],
      ]);
      expect(l.leaves.find((x) => x.node.name === 'x')).toMatchObject({ colorKey: 'Sub', fill: 1 });
    });
  });

  it('formats values with valueFormat, and hides them under showValues: false', () => {
    const m = model([section('s', leaf('a', 1234.5))]);
    expect(layoutTreemap(m, context(theme)).sections[0]!.valueText!.text).toBe('1,234.5');
    expect(
      layoutTreemap(m, context(theme, { valueFormat: '$0,0' })).sections[0]!.valueText!.text
    ).toBe('$1,234.5');
    const off = layoutTreemap(m, context(theme, { showValues: false }));
    expect(off.sections[0]!.valueText).toBeUndefined();
    expect(off.leaves[0]!.valueText).toBeUndefined();
  });

  it('gives a NaN leaf no area and no value (D402)', () => {
    const l = layoutTreemap(model([leaf('a', Number.NaN), leaf('b', 2)]), context(theme));
    const a = l.leaves.find((x) => x.node.name === 'a')!;
    expect(a.value).toBe(0);
    expect(a.box.width * a.box.height).toBe(0);
    expect(a.valueText).toBeUndefined();
  });

  it('prints no value that is not finite (D402)', () => {
    const l = layoutTreemap(
      model([section('s', leaf('a', 1e308), leaf('b', 1e308)), leaf('c', Infinity)]),
      context(theme)
    );
    expect(l.sections[0]!.value).toBe(Infinity);
    expect(l.sections[0]!.valueText).toBeUndefined();
    const c = l.leaves.find((x) => x.node.name === 'c')!;
    expect(c.valueText).toBeUndefined();
    expect(c.box.width * c.box.height).toBe(0);
    const a = l.leaves.find((x) => x.node.name === 'a')!;
    // A finite value still prints, as d3's `,` (`.12~g`) writes it.
    expect(a.valueText?.text).toBe('1e+308');
  });

  it('decodes entities; a tag is read, not printed (#1368, labels.spec.ts)', () => {
    const l = layoutTreemap(model([leaf('a &amp; &#9829; <b>', 1)]), context(theme));
    expect(l.leaves[0]!.label!.text).toBe('a & ♥');
    const plain = layoutTreemap(model([leaf('a &amp; &#9829;', 1)]), context(theme));
    expect(plain.leaves[0]!.label).toMatchObject({ text: 'a & ♥' });
    expect(plain.leaves[0]!.label!.block).toBeUndefined();
  });

  it('bounds what is drawn, padded by diagramPadding; with no rows, the canvas', async () => {
    const v12 = await treemapTestTheme('redux-color');
    const old = layoutTreemap(model([leaf('a', 1)]), context(v12));
    // The leaf and half its 3 px stroke (v12's, `treemapLeafStrokeWidth`), then 8 px.
    expect(old.strokes).toEqual({ section: 2, leaf: 3 });
    expect(old.bounds).toEqual({ x: 0.5, y: 25.5, width: 999, height: 374 });
    // The default theme outlines at 1.5 px (D909).
    const l = layoutTreemap(model([leaf('a', 1)]), context(theme));
    expect(l.strokes).toEqual({ section: 1.5, leaf: 1.5 });
    expect(l.bounds).toEqual({ x: 1.25, y: 26.25, width: 997.5, height: 372.5 });
    const empty = layoutTreemap(model([], { title: 'T' }), context(theme, { diagramPadding: 0 }));
    expect(empty.bounds).toEqual({ x: 0, y: 0, width: 1000, height: 430 });
  });

  it('resets a class font override when a later bare property omits a colon', () => {
    const m = model([leaf('a', 1, 'big')], {
      classes: [
        { name: 'big', styles: ['font-size:20px', 'font-size'], textStyles: [], astId: 'c:big' },
      ],
    });
    expect(layoutTreemap(m, context(theme)).leaves[0]!.label!.font.size).toBe(38);
  });

  it('preserves descending size fitting and truncation for non-monotone custom measurers even with colliding id', () => {
    const nonMonotone: Measurer = {
      id: 'table',
      width(text, font) {
        if (text === 'leaf') {
          if (font.size === 38) return 144;
          if (font.size === 21) return 70;
          if (font.size === 20) return 73;
          if (font.size === 19) return 70;
          return font.size > 21 ? 200 : 70;
        }
        if (text === 'abcdef') return 72;
        if (text === 'a...') return 19;
        if (text === 'abc...') return 17;
        return 25;
      },
      metrics: (font) => ({
        ascent: font.size * 0.8,
        descent: font.size * 0.2,
        lineHeight: font.size,
      }),
    };
    const l = layoutTreemap(model([leaf('leaf', 1)]), {
      ...context(theme, { nodeWidth: 10, nodeHeight: 15, padding: 0 }),
      measurer: nonMonotone,
    });
    // Leaf width is 80 (canvas 100 minus root inset 20, minus 2*4 padding = 72); descending scan picks 21px over 19px.
    expect(l.leaves[0]!.label!.font.size).toBe(21);

    const sec = layoutTreemap(model([section('abcdef', leaf('x', 1))]), {
      ...context(theme, { nodeWidth: 5, nodeHeight: 15, padding: 0, showValues: false }),
      measurer: nonMonotone,
    });
    // Section width is 30 (canvas 50 minus root inset 20); header space is 30 - 6 - 6 = 18; binary search tries 3 chars first and keeps `abc...`.
    expect(sec.sections[0]!.label!.text).toBe('abc...');
  });

  it('handles very large class font-size without 32-bit midpoint overflow', () => {
    const m = model([leaf('a', 1, 'huge')], {
      classes: [
        { name: 'huge', styles: ['font-size:2147483640px'], textStyles: [], astId: 'c:huge' },
      ],
    });
    const monotone: Measurer = markMonotone({
      id: 'table',
      width: (_text, font) => (font.size <= 2_147_483_630 ? 500 : 1_000_000),
      metrics: halfEm.metrics,
    });
    const l = layoutTreemap(
      m,
      context(theme, { nodeWidth: 100, nodeHeight: 300_000_000, padding: 0 }, monotone)
    );
    expect(l.leaves[0]!.label!.font.size).toBe(2_147_483_630);
  });

  it('searches a two-line label at a very large class font-size without a 32-bit midpoint', () => {
    const m = model([leaf('a\nb', 1, 'huge')], {
      classes: [
        { name: 'huge', styles: ['font-size:2147483640px'], textStyles: [], astId: 'c:huge' },
      ],
    });
    const sizes = new Set<number>();
    const monotone: Measurer = markMonotone({
      id: 'table',
      width: (_text, font) => {
        sizes.add(font.size);
        return font.size <= 2_147_483_630 ? 500 : 1_000_000;
      },
      metrics: halfEm.metrics,
    });
    const l = layoutTreemap(
      m,
      context(theme, { nodeWidth: 100, nodeHeight: 700_000_000, padding: 0 }, monotone)
    );
    expect(l.leaves[0]!.label!.block!.lines).toHaveLength(2);
    expect(l.leaves[0]!.label!.font.size).toBe(2_147_483_630);
    // A wrapped midpoint walks up 1 px at a time from the guess.
    expect(sizes.size).toBeLessThan(80);
  });

  it('steps a label that holds an inline box, sized by its provider', () => {
    // The box is narrow enough at 21 px and at 19 px, but not at 20 px: a search from a guess
    // of 19 would stop there, the steps stop at 21.
    const box = (_source: string, request: { font: { size: number } }) => {
      const { size } = request.font;
      const width = size === 21 || size <= 19 ? 70 : size === 20 ? 73 : size === 38 ? 144 : 200;
      return { width, height: 10, baseline: 8, node: { tag: 'g' as const } };
    };
    const l = layoutTreemap(model([leaf('$x$', 1)]), {
      ...context(theme, { nodeWidth: 10, nodeHeight: 15, padding: 0 }, markMonotone({ ...halfEm })),
      inline: inlineSpans([{ open: '$', close: '$', box }], () => undefined),
    });
    expect(l.leaves[0]!.label!.font.size).toBe(21);
  });

  it('draws no header label for a section with an empty name', () => {
    const l = layoutTreemap(model([section('', leaf('x', 1))]), context(theme));
    expect(l.sections[0]!.label).toBeUndefined();
  });

  it('extracts inline boxes once per label across full treemap layout', () => {
    const box = vi.fn(() => ({
      width: 20,
      height: 14,
      baseline: 11,
      node: { tag: 'g' as const },
    }));
    const l = layoutTreemap(model([section('$$s$$', leaf('$$a$$', 1))], { title: '$$t$$' }), {
      ...context(theme),
      inline: inlineSpans([{ open: '$$', close: '$$', box }], () => undefined),
    });
    expect(l.title?.block).toBeDefined();
    expect(l.sections[0]!.label?.block).toBeDefined();
    expect(l.leaves[0]!.label?.block).toBeDefined();
    expect(box).toHaveBeenCalledTimes(3);
  });
});
