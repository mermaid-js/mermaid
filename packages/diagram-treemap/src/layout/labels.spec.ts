/**
 * Treemap labels by the label rule (#1368, #1403): the title, section and leaf labels are read by
 * core's label handler and fitted as one block of lines and runs; a label that reads as one line
 * of text in one style is fitted and drawn as one string, as before (D405). With
 * `markdownAlwaysOn` every label is markdown and takes the block path; the rest holds in both
 * modes.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  inlineSpans,
  markMonotone,
  type BoxRun,
  type MeasuredLabel,
  type Measurer,
  type SvgFragment,
} from '@mermaid-js/core/text';
import type { Theme } from '@mermaid-js/core/theme';
import { parseTreemap } from '../parser/index.ts';
import type { TreemapModel, TreemapNode } from '../model.ts';
import { treemapTestTheme } from '../test-context.ts';
import { context, halfEm, leaf, model, section } from './fixtures.ts';
import { layoutTreemap } from './index.ts';
import { treemapLayoutViolations } from './invariants.ts';
import type { TreemapLayoutContext } from './layout.ts';
import { truncateBlock } from './text.ts';
import type { TreemapText } from './types.ts';

let theme: Theme;
beforeAll(async () => {
  theme = await treemapTestTheme();
});

const MODES: readonly [string, (ctx: TreemapLayoutContext) => TreemapLayoutContext][] = [
  ['default', (ctx) => ctx],
  ['markdownAlwaysOn', (ctx) => ({ ...ctx, config: { ...ctx.config, markdownAlwaysOn: true } })],
];

const md = (node: TreemapNode): TreemapNode => ({ ...node, markdown: true });

/** A text's lines, a bold run as `[b:…]` and an italic run as `[i:…]`, lines joined by ` / `. */
function shown(t: TreemapText | undefined): string | undefined {
  if (!t) return undefined;
  if (!t.block) return t.text;
  return t.block.lines
    .map((line) =>
      line
        .map((r) =>
          r.italic ? `[i:${r.text}]` : r.bold && t.font.weight < 700 ? `[b:${r.text}]` : r.text
        )
        .join('')
    )
    .join(' / ');
}

describe('treemap labels in the default mode', () => {
  it('draws plain markdown markers and a code span as written, as one string', () => {
    for (const name of ['leaf **bold** _ital_', 'leaf a `code` b', '`leaf **bold**`']) {
      const label = layoutTreemap(model([leaf(name, 1)]), context(theme)).leaves[0]!.label;
      expect(label?.text).toBe(name);
      expect(label?.block).toBeUndefined();
    }
  });

  it('warns once per label that holds markdown it does not read', () => {
    const codes: string[] = [];
    const ctx = { ...context(theme), warn: (w: { code: string }) => void codes.push(w.code) };
    layoutTreemap(model([section('s **b**', leaf('a', 1)), leaf('`c **d**`', 1)]), ctx);
    expect(codes).toEqual(['MARKDOWN_NOT_READ']);
  });
});

describe('treemap labels with markdownAlwaysOn', () => {
  const on = (): TreemapLayoutContext => MODES[1]![1](context(theme));

  it('reads every label kind as markdown', () => {
    const l = layoutTreemap(
      model([section('section **bold** _ital_', leaf('leaf **bold** _ital_', 1))], {
        title: 'title **bold** _ital_',
      }),
      on()
    );
    expect(shown(l.title)).toBe('title [b:bold] [i:ital]');
    expect(shown(l.sections[0]!.label)).toBe('section bold [i:ital]');
    expect(shown(l.leaves[0]!.label)).toBe('leaf [b:bold] [i:ital]');
  });

  it('fits a markdown leaf as the default mode fits the same text, or hides it', () => {
    const name = 'a **long** label '.repeat(6);
    const plain = name.replaceAll('**', '');
    const fit = (n: string, ctx: TreemapLayoutContext) =>
      layoutTreemap(model([leaf(n, 1), leaf('b', 9)]), ctx).leaves.find((x) => x.node.name === n)!;
    // The half-em measurer gives bold no extra width: the sizes match.
    expect(fit(name, on()).label?.font.size).toBe(fit(plain, context(theme)).label?.font.size);
    const tiny = layoutTreemap(model([leaf(name, 1), leaf('b', 4000)]), on()).leaves.find(
      (x) => x.node.name === name
    )!;
    expect(tiny.label).toBeUndefined();
  });
});

describe.each(MODES)('treemap labels (%s)', (_name, mode) => {
  const lay = (m: TreemapModel) => layoutTreemap(m, mode(context(theme)));
  const leafText = (node: TreemapNode) => lay(model([node])).leaves[0]!.label;

  it('reads a marked markdown string as markdown, without its backticks', () => {
    const label = leafText(md(leaf('`leaf **bold** _ital_`', 1)));
    const runs = label!.block!.lines[0]!;
    expect(runs.map((r) => [r.text, !!r.bold, !!r.italic])).toEqual([
      ['leaf ', false, false],
      ['bold', true, false],
      [' ', false, false],
      ['ital', false, true],
    ]);
  });

  it('draws tags and breaks at <br> and at a written \\n', () => {
    const tags = leafText(leaf('a <b>bold</b><br>H<sub>2</sub>O', 1))!;
    expect(tags.block!.lines.map((l) => l.map((r) => r.text).join(''))).toEqual(['a bold', 'H2O']);
    expect(tags.text).toBe('a bold\nH2O');
    const broken = leafText(leaf('one\\ntwo', 1))!;
    expect(broken.text).toBe('one\ntwo');
    // The block is centred on the leaf, two lines high.
    expect(broken.box.height).toBe(2 * broken.block!.lineHeight);
    expect(broken.box.y + broken.box.height / 2).toBe(broken.y);
  });

  it('shrinks a block to fit and puts the value under it', () => {
    const name = `${'x'.repeat(40)}\\ntwo`;
    const l = lay(model([leaf(name, 1), leaf('b', 1)])).leaves.find((x) => x.node.name === name)!;
    expect(l.label!.font.size).toBeLessThan(38);
    expect(l.valueText!.box.y).toBeGreaterThanOrEqual(l.label!.box.y + l.label!.box.height);
  });

  it('finds the size of a block in a few layouts, the largest that fits', () => {
    // Each size asked is a label layout, and a DOM layout under HTML labels.
    const long = 'x'.repeat(40);
    const name = `${long}\\ntwo`;
    const sizes = new Set<number>();
    const counting = (): Measurer => ({
      ...halfEm,
      width: (text, font, style) => {
        if (text === long) sizes.add(font.size);
        return halfEm.width(text, font, style);
      },
    });
    // The search is for a measurer marked monotone; any other is stepped 1 px at a time.
    const searched = markMonotone(counting());
    const steps = counting();
    const fitted = (value: number, measurer = searched) => {
      sizes.clear();
      const l = layoutTreemap(
        model([leaf(name, value), leaf('b', 100)]),
        mode(context(theme, {}, measurer))
      ).leaves.find((x) => x.node.name === name)!;
      return { l, asked: sizes.size };
    };
    // v12's steps, 1 px at a time. 40 half-em characters are 20 px wide per px of size, the
    // block is two lines high, the value under it is 0.6 of the size, and 4 px stay free on
    // each side.
    const stepped = (box: { width: number; height: number }): number | undefined => {
      const tall = (s: number) => 2 * s + 2 + Math.max(6, Math.min(28, Math.round(s * 0.6)));
      let size = 38;
      while (20 * size > box.width - 8 && size > 8) size--;
      while (tall(size) > box.height - 8 && size > 8) size--;
      // Hidden when it does not fit at the smallest size either.
      return 20 * size <= box.width - 8 && 2 * size <= box.height - 8 ? size : undefined;
    };
    const found = [400, 100, 30, 10].map((value) => {
      const { l, asked } = fitted(value);
      expect(l.label?.font.size).toBe(stepped(l.box));
      expect(asked).toBeLessThanOrEqual(6);
      expect(fitted(value, steps).l.label?.font.size).toBe(l.label?.font.size);
      return l.label?.font.size;
    });
    // The cases differ: from the full size down to a small one.
    expect(new Set(found).size).toBeGreaterThan(2);
  });

  it('binary-searches monotone boxes in fitBlockLeaf and falls back to stepping for non-monotone boxes (#8990)', () => {
    const long = 'x'.repeat(24);
    const runFit = (modeKind: 'monotone' | 'nonMonotone' | 'flipMidSearch') => {
      const asked = new Set<number>();
      const spans = inlineSpans([], () => undefined);
      spans.boxer = (raw, req) => {
        if (raw === long) asked.add(req.font.size);
        const isMono =
          modeKind === 'monotone' || (modeKind === 'flipMidSearch' && req.font.size >= 38);
        const width = Math.ceil(raw.length * req.font.size * 0.55);
        const height = Math.ceil(req.font.size * 1.5);
        return {
          width,
          height,
          baseline: Math.ceil(height * 0.8),
          ...(isMono && { monotone: true }),
          node: {
            tag: 'g',
            attrs: { class: 'mermaid-html-label' },
            children: [
              { tag: 'rect', attrs: { width, height, fill: 'none' } },
              { tag: 'desc', children: [raw] },
            ],
          },
        };
      };
      const l = layoutTreemap(model([leaf(long, 30), leaf('b', 100)]), {
        ...mode(context(theme, {}, markMonotone({ ...halfEm }))),
        inline: spans,
      }).leaves.find((x) => x.node.name === long)!;
      return { size: l.label?.font.size, asked: asked.size };
    };

    const monotone = runFit('monotone');
    const stepped = runFit('nonMonotone');
    const flipped = runFit('flipMidSearch');
    expect(monotone.size).toBe(stepped.size);
    expect(monotone.size).toBeLessThan(38);
    expect(monotone.asked).toBeLessThanOrEqual(6);
    expect(stepped.asked).toBeGreaterThan(monotone.asked * 2);
    expect(flipped.size).toBe(stepped.size);
    expect(flipped.asked).toBeGreaterThan(monotone.asked);
  });

  it('clamps an overflowing HTML placeholder box in section headers and complex leaves without mutating the cached node (#8990)', () => {
    const htmlNode = (raw: string, width: number, height: number): SvgFragment => ({
      tag: 'g',
      attrs: { class: 'mermaid-html-label' },
      children: [
        { tag: 'rect', attrs: { width, height, fill: 'none' } },
        { tag: 'desc', children: [`<div>${raw}</div>`] },
      ],
    });
    const originalNodes = new Map<string, SvgFragment>();
    const spans = inlineSpans([], () => undefined);
    spans.boxer = (raw, req) => {
      const width = Math.ceil(raw.length * req.font.size * 0.6);
      const height = Math.ceil(req.font.size * 1.5);
      const node = htmlNode(raw, width, height);
      originalNodes.set(`${raw}@${req.font.size}`, node);
      return { width, height, baseline: Math.ceil(height * 0.8), monotone: true, node };
    };
    const ctx = { ...mode(context(theme, {}, markMonotone({ ...halfEm }))), inline: spans };

    // Section header overflow: rect width is clamped to the section's available header space.
    const longSec = 'LongSectionName '.repeat(12).trim();
    const secLayout = layoutTreemap(model([section(longSec, leaf('a', 1))]), ctx);
    const secLabel = secLayout.sections[0]!.label!;
    const secRun = secLabel.block!.lines[0]![0]! as BoxRun;
    const secRect = secRun.node.children!.find(
      (c): c is SvgFragment => typeof c !== 'string' && c.tag === 'rect'
    )!;
    expect(secLabel.box.width).toBeLessThan(secLayout.sections[0]!.box.width);
    expect(secRect.attrs?.width).toBe(secRun.width);
    expect(secRun.node.attrs?.class).toBe('mermaid-html-label mermaid-html-label-clip');
    // Cached original node was not mutated in place.
    const origRect = originalNodes.get(`${longSec}@12`)!.children![0] as SvgFragment;
    expect(Number(origRect.attrs?.width)).toBeGreaterThan(secLayout.sections[0]!.box.width);

    // Complex treemap (>20 leaves) leaf overflow at minLabelSize: clamped cleanly inside the leaf.
    const leaves = Array.from({ length: 21 }, (_, i) => leaf(`l${i}`, 1));
    leaves[0] = leaf('WideComplexLeafLabel '.repeat(10).trim(), 1);
    const leafLayout = layoutTreemap(model(leaves), ctx);
    const wideLeaf = leafLayout.leaves.find((x) => x.node.name.startsWith('WideComplex'))!;
    expect(wideLeaf.label).toBeDefined();
    const leafRun = wideLeaf.label!.block!.lines[0]![0]! as BoxRun;
    const leafRect = leafRun.node.children!.find(
      (c): c is SvgFragment => typeof c !== 'string' && c.tag === 'rect'
    )!;
    expect(wideLeaf.label!.box.width).toBeLessThanOrEqual(wideLeaf.box.width);
    expect(leafRect.attrs?.width).toBe(leafRun.width);
    expect(leafRun.node.attrs?.class).toBe('mermaid-html-label mermaid-html-label-clip');
  });

  it('keeps non-HTML inline boxes atomic during section truncation instead of slicing their text (#8990)', () => {
    const spans = inlineSpans(
      [
        {
          open: '$$',
          close: '$$',
          box: (src) => ({
            width: src === 'huge' ? 2000 : 30,
            height: 14,
            baseline: 11,
            node: { tag: 'g', attrs: { class: 'math' } },
          }),
        },
      ],
      () => undefined
    );
    const ctx = { ...mode(context(theme, {}, markMonotone({ ...halfEm }))), inline: spans };

    // A small atomic box followed by long text preserves the box intact and truncates the text.
    const mixed = layoutTreemap(model([section(`$$ok$$ ${'w'.repeat(200)}`, leaf('x', 1))]), ctx)
      .sections[0]!.label!;
    const [boxRun, textRun] = mixed.block!.lines[0]!;
    expect(boxRun!.kind).toBe('box');
    expect(boxRun!.width).toBe(30);
    expect(textRun!.kind).toBeUndefined();
    expect(textRun!.text).toMatch(/\.\.\.$/);
    expect(mixed.box.width).toBeLessThanOrEqual(960);

    // A lone overflowing non-HTML box falls back to plain ellipsis text, never a corrupted box.
    const lone = layoutTreemap(model([section('$$huge$$', leaf('x', 1))]), ctx).sections[0]!.label!;
    expect(lone.block!.lines[0]![0]!.kind).toBeUndefined();
    expect(lone.block!.lines[0]![0]!.text).toBe('...');
  });

  it('recomputes height and drops stale baselines when a tall box falls back to ellipsis, and matches grownBaselines when a box survives (#9268)', () => {
    const tallSpans = inlineSpans(
      [
        {
          open: '$$',
          close: '$$',
          box: (src) =>
            src === 'huge'
              ? {
                  width: 2000,
                  height: 40,
                  baseline: 35,
                  node: { tag: 'g', attrs: { class: 'math' } },
                }
              : {
                  width: 30,
                  height: 20,
                  baseline: 17,
                  node: { tag: 'g', attrs: { class: 'math' } },
                },
        },
      ],
      () => undefined
    );
    const ctx = { ...mode(context(theme, {}, markMonotone({ ...halfEm }))), inline: tallSpans };

    // Section header taller than M.sectionHeader (25): after falling back to plain '...', height
    // shrinks to lineHeight (no stale baselines) so the section label renders instead of dropping.
    const sec = layoutTreemap(model([section('$$huge$$', leaf('x', 1))]), ctx).sections[0]!;
    expect(sec.label).toBeDefined();
    expect(sec.label!.text).toBe('...');
    expect(sec.label!.block!.height).toBe(sec.label!.block!.lineHeight);
    expect(sec.label!.block!.baselines).toBeUndefined();

    // Complex treemap (>20 leaves) leaf with the same tall overflowing box: renders '...' at lineHeight.
    const leaves = Array.from({ length: 21 }, (_, i) => leaf(`l${i}`, 1));
    leaves[0] = leaf('$$huge$$', 1);
    const complexLeaf = layoutTreemap(model(leaves), ctx).leaves.find(
      (x) => x.node.name === '$$huge$$'
    )!;
    expect(complexLeaf.label).toBeDefined();
    expect(complexLeaf.label!.text).toBe('...');
    expect(complexLeaf.label!.block!.height).toBe(complexLeaf.label!.block!.lineHeight);
    expect(complexLeaf.label!.block!.baselines).toBeUndefined();

    // Multi-line section header whose surviving line 0 keeps a tall box (height 20, baseline 17):
    // height = max(ascent, 17) + max(descent, 20 - 17), matching core's grownBaselines().
    const kept = layoutTreemap(model([section('$$ok$$\\nsecond', leaf('x', 1))]), ctx).sections[0]!
      .label!.block!;
    const ascent = kept.baseline;
    const descent = kept.lineHeight - ascent;
    const expectedAbove = Math.max(ascent, 17);
    const expectedBelow = Math.max(descent, 20 - 17);
    expect(kept.height).toBe(expectedAbove + expectedBelow);
    expect(kept.baselines).toEqual([expectedAbove]);
  });

  it('returns undefined in truncateBlock when space <= 0, space < 1 for HTML boxes, or HTML placeholder lacks a rect (#9268)', () => {
    const font = { family: 'arial', size: 12, weight: 400 };
    const htmlBoxLabel = (children?: readonly SvgFragment[]): MeasuredLabel => ({
      lines: [
        [
          {
            kind: 'box',
            text: 'Long label',
            style: 0,
            width: 200,
            height: 18,
            baseline: 14,
            node: {
              tag: 'g',
              attrs: { class: 'mermaid-html-label' },
              ...(children ? { children } : {}),
            },
          } as BoxRun,
        ],
      ],
      widths: [200],
      indents: [0],
      width: 200,
      height: 18,
      lineHeight: 14,
      baseline: 11,
      baselines: [14],
    });
    const withRect = htmlBoxLabel([
      { tag: 'rect', attrs: { width: 200, height: 18, fill: 'none' } },
      { tag: 'desc', children: ['<div>Long label</div>'] },
    ]);
    const withoutRect = htmlBoxLabel([{ tag: 'desc', children: ['<div>Long label</div>'] }]);

    expect(truncateBlock(withRect, font, halfEm, 0, true)).toBeUndefined();
    expect(truncateBlock(withRect, font, halfEm, -5, true)).toBeUndefined();
    expect(truncateBlock(withRect, font, halfEm, 0.5, true)).toBeUndefined();
    expect(truncateBlock(withoutRect, font, halfEm, 50, true)).toBeUndefined();
  });

  it('keeps a section label to its first line, with ... after it', () => {
    const s = lay(model([section('section one\\ntwo', leaf('x', 1))])).sections[0]!;
    expect(s.label!.text).toBe('section one...');
    expect(s.label!.block!.left).toBe(true);
    const tags = lay(model([section('a <i>b</i>', leaf('x', 1))])).sections[0]!;
    expect(shown(tags.label)).toBe('a [i:b]');
  });

  it('truncates a styled section label run by run', () => {
    const long = `<i>${'x'.repeat(200)}</i>`;
    const s = lay(model([section(long, leaf('x', 1))])).sections[0]!;
    expect(s.label!.text).toMatch(/^x+\.\.\.$/);
    expect(s.label!.block!.lines[0]![0]!.italic).toBe(true);
    expect(s.label!.box.width).toBeLessThanOrEqual(s.box.width);
  });

  it('truncates a styled leaf label line by line in a complex treemap', () => {
    const leaves = Array.from({ length: 21 }, (_, i) => leaf(`l${i}`, 1));
    leaves[0] = leaf(`<b>${'w'.repeat(400)}</b>\\nshort`, 1);
    const l = lay(model(leaves)).leaves.find((x) => x.node.name.startsWith('<b>'))!;
    expect(l.label!.text).toMatch(/^w+\.\.\.\nshort$/);
    expect(l.label!.block!.lines[0]!.every((r) => r.bold)).toBe(true);
    expect(l.label!.box.width).toBeLessThanOrEqual(l.box.width);
  });

  it('widens the title band by the extra lines of a title', () => {
    const one = lay(model([leaf('a', 1)], { title: 'T' }));
    const two = lay(model([leaf('a', 1)], { title: 'one<br>two' }));
    expect(two.titleBand).toBe(one.titleBand + two.title!.block!.lineHeight);
    expect(two.leaves[0]!.box.y).toBe(one.leaves[0]!.box.y + two.title!.block!.lineHeight);
    expect(two.title!.box.y).toBeGreaterThanOrEqual(0);
    const quoted = lay(model([leaf('a', 1)], { title: '"`a **b**`"' }));
    expect(shown(quoted.title)).toBe('a [b:b]');
  });

  it('shrinks taller block and HTML-boxed leaf labels so the numeric value fits below (#9378)', () => {
    const docModel = model([
      section('Section 1', leaf('Leaf 1.1', 12), section('Section 1.2', leaf('Leaf 1.2.1', 12))),
      section('Section 2', leaf('Leaf 2.1', 20), leaf('Leaf 2.2', 25), leaf('Leaf 2.3', 12)),
    ]);
    const spans = inlineSpans([], () => undefined);
    spans.boxer = (raw, req) => {
      const width = Math.ceil(raw.length * req.font.size * 0.55);
      const height = Math.ceil(req.font.size * 1.5);
      return {
        width,
        height,
        baseline: Math.ceil(height * 0.8),
        monotone: true,
        node: {
          tag: 'g',
          attrs: { class: 'mermaid-html-label' },
          children: [
            { tag: 'rect', attrs: { width, height, fill: 'none' } },
            { tag: 'desc', children: [`<div>${raw}</div>`] },
          ],
        },
      };
    };
    const htmlLayout = layoutTreemap(docModel, {
      ...mode(context(theme, {}, markMonotone({ ...halfEm }))),
      inline: spans,
    });
    const leaf23 = htmlLayout.leaves.find((x) => x.node.name === 'Leaf 2.3')!;
    expect(leaf23.label).toBeDefined();
    expect(leaf23.valueText?.text).toBe('12');
    expect(leaf23.valueText!.box.y).toBeGreaterThanOrEqual(
      leaf23.label!.box.y + leaf23.label!.box.height
    );
    expect(treemapLayoutViolations(docModel, htmlLayout)).toEqual([]);

    // Multi-line SVG leaf label in the same medium-height tile also shrinks to keep its value.
    const multiModel = model([
      section('Section 1', leaf('Leaf 1.1', 12), section('Section 1.2', leaf('Leaf 1.2.1', 12))),
      section('Section 2', leaf('Leaf 2.1', 20), leaf('Leaf 2.2', 25), leaf('Leaf 2.3\\nsub', 12)),
    ]);
    const multiLayout = lay(multiModel);
    const multiLeaf = multiLayout.leaves.find((x) => x.node.name === 'Leaf 2.3\\nsub')!;
    expect(multiLeaf.label).toBeDefined();
    expect(multiLeaf.valueText?.text).toBe('12');
    expect(treemapLayoutViolations(multiModel, multiLayout)).toEqual([]);
  });

  it('falls back to a label-only fit when no size can also fit the leaf value (#9378)', () => {
    // Non-monotone provider: size 38 fits the tile (height 40 <= 72) while smaller sizes jump to
    // height 80 (> 72). No size fits the value below the centred label, yet the label at 38 stays.
    const nonMonoSpans = inlineSpans([], () => undefined);
    nonMonoSpans.boxer = (raw, req) => {
      const height = req.font.size === 38 ? 40 : 80;
      const baseline = req.font.size === 38 ? 32 : 64;
      return {
        width: 10,
        height,
        baseline,
        node: {
          tag: 'g',
          attrs: { class: 'mermaid-html-label' },
          children: [
            { tag: 'rect', attrs: { width: 10, height, fill: 'none' } },
            { tag: 'desc', children: [`<div>${raw}</div>`] },
          ],
        },
      };
    };
    const rootLeaf = model([leaf('Only', 12)]);
    const nonMonoLayout = layoutTreemap(rootLeaf, {
      ...mode(context(theme, { nodeWidth: 20, nodeHeight: 12.5, padding: 0 }, halfEm)),
      inline: nonMonoSpans,
    });
    const only = nonMonoLayout.leaves[0]!;
    expect(only.box.height).toBe(80);
    expect(only.label?.font.size).toBe(38);
    expect(only.valueText).toBeUndefined();
    expect(treemapLayoutViolations(rootLeaf, nonMonoLayout)).toEqual([]);

    // Monotone HTML-boxed label in a shallow tile (box.height = 32, availableHeight = 24):
    // even at minLabelSize (8px -> height 12, value 6) the value does not fit below centre, so
    // fallback preserves the larger label-only size (10px) instead of clamping to 8px.
    const monoSpans = inlineSpans([], () => undefined);
    monoSpans.boxer = (raw, req) => {
      const width = Math.ceil(raw.length * req.font.size * 0.55);
      const height = Math.ceil(req.font.size * 1.5);
      return {
        width,
        height,
        baseline: Math.ceil(height * 0.8),
        monotone: true,
        node: {
          tag: 'g',
          attrs: { class: 'mermaid-html-label' },
          children: [
            { tag: 'rect', attrs: { width, height, fill: 'none' } },
            { tag: 'desc', children: [`<div>${raw}</div>`] },
          ],
        },
      };
    };
    const shallowLayout = layoutTreemap(rootLeaf, {
      ...mode(
        context(theme, { nodeWidth: 20, nodeHeight: 7.7, padding: 0 }, markMonotone({ ...halfEm }))
      ),
      inline: monoSpans,
    });
    const shallow = shallowLayout.leaves[0]!;
    expect(shallow.box.height).toBe(32);
    expect(shallow.label?.font.size).toBe(10);
    expect(shallow.valueText).toBeUndefined();
    expect(treemapLayoutViolations(rootLeaf, shallowLayout)).toEqual([]);
  });
});

describe('treemap parser: markdown strings', () => {
  const names = (src: string) => parseTreemap(src).model.roots.map((n) => [n.name, n.markdown]);

  it('marks a name written as "`…`", and only that', () => {
    expect(
      names('treemap-beta\n  "`a **b**`": 1\n  \'`c`\': 1\n  "a `b` c": 1\n  "x": 1\n')
    ).toEqual([
      ['`a **b**`', true],
      ['`c`', undefined],
      ['a `b` c', undefined],
      ['x', undefined],
    ]);
  });
});
