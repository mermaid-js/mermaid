/**
 * The renderer reads its lengths in the render's units (`ctx.units`), as the layout did, not
 * from a fixed px profile (spec #125 final review, finding 11).
 */
import type { DiagramPlugin } from '@mermaid-js/core';
import { describe, expect, it } from 'vitest';
import type { ResolvedConfig } from '@mermaid-js/core/config';
import { cellProfile, pxProfile } from '@mermaid-js/core/layout';
import type { UnitProfile } from '@mermaid-js/core/layout';
import { streamWriter } from '@mermaid-js/core/svg';
import { layoutLabel, tableMeasurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import { layoutSequence, type SequenceLayout } from '../layout/index.ts';
import { parseSequence } from '../parser/index.ts';
import { renderSequence } from './render.ts';
import { sequence as diagramPlugin } from '../plugin.ts';

/** The diagram's own theme table (D331), passed to `createTheme` as the pipeline does. */
const { theme: diagramTheme }: Pick<DiagramPlugin, 'id' | 'theme'> = diagramPlugin;

async function svgWith(units: UnitProfile): Promise<string> {
  const theme = createTheme(await loadTheme('classic'), { diagram: diagramTheme });
  const config = { sequence: { showSequenceNumbers: true } } as unknown as ResolvedConfig;
  const { model } = parseSequence('sequenceDiagram\nA->>B: hi');
  const ctx = { config, theme, units, warn: () => {}, idPrefix: 's', version: '13' };
  const layout = layoutSequence(model, { ...ctx, measurer: tableMeasurer, units: pxProfile });
  const w = streamWriter();
  renderSequence(model, layout, ctx, w);
  return w.finish();
}

describe('renderSequence lengths', () => {
  it('come from the render context units', async () => {
    const px = await svgWith(pxProfile);
    expect(px).toMatch(/<circle[^>]* r="12"/);
    // Same layout, cell units: the badge radius is the cell table's, so the units were read.
    expect(await svgWith(cellProfile())).not.toBe(px);
  });
});

const ALIGN_SOURCE = `sequenceDiagram
  A->>B: a fairly long message line one<br>short
  Note over A,B: a note line one that is long<br>short
  A->>B: one line`;

async function alignedSvg(
  align?: 'left' | 'center' | 'right',
  edit: (l: SequenceLayout) => SequenceLayout = (l) => l
) {
  const theme = createTheme(await loadTheme('classic'), { diagram: diagramTheme });
  const sequence = align === undefined ? {} : { messageAlign: align, noteAlign: align };
  const config = { sequence } as unknown as ResolvedConfig;
  const { model } = parseSequence(ALIGN_SOURCE);
  const ctx = { config, theme, units: pxProfile, warn: () => {}, idPrefix: 's', version: '13' };
  const layout = edit(layoutSequence(model, { ...ctx, measurer: tableMeasurer }));
  const w = streamWriter();
  renderSequence(model, layout, ctx, w);
  return { svg: w.finish(), layout };
}

/** The `<text>` of each label with class `cls`: its anchor and each line's x. */
function texts(svg: string, cls: string): { anchor: string; xs: number[] }[] {
  const re = new RegExp(`<text[^>]*class="${cls}"[^>]*>(.*?)</text>`, 'g');
  return [...svg.matchAll(re)].map(([whole, body = '']) => {
    const head = whole.slice(0, whole.indexOf('>'));
    const xs = body.includes('<tspan')
      ? [...body.matchAll(/<tspan[^>]* x="([^"]+)"/g)].map((m) => Number(m[1]))
      : [Number(/ x="([^"]+)"/.exec(head)?.[1])];
    return { anchor: /text-anchor="([^"]+)"/.exec(head)?.[1] ?? '', xs };
  });
}

describe('messageAlign and noteAlign (#1241)', () => {
  it('left: every line of a multi-line message and note starts at the left edge of its box', async () => {
    const { svg, layout } = await alignedSvg('left');
    const message = layout.messages[0]!.label!;
    const note = layout.notes[0]!.label;
    expect(texts(svg, 'messageText')[0]).toEqual({ anchor: 'start', xs: [message.x, message.x] });
    expect(texts(svg, 'noteText')[0]).toEqual({ anchor: 'start', xs: [note.x, note.x] });
  });

  it('right: every line of a multi-line message and note ends at the right edge of its box', async () => {
    const { svg, layout } = await alignedSvg('right');
    const drawn = [texts(svg, 'messageText')[0]!, texts(svg, 'noteText')[0]!];
    const boxes = [layout.messages[0]!.label!, layout.notes[0]!.label];
    drawn.forEach((d, i) => {
      const box = boxes[i]!;
      expect(d.anchor).toBe('start');
      // The short second line is narrower than the box: it starts further right.
      expect(d.xs[1]).toBeGreaterThan(d.xs[0]!);
      // The writer rounds each x to 0.01.
      for (const [j, x] of d.xs.entries())
        expect(x + box.text.widths[j]!).toBeCloseTo(box.x + box.width, 2);
    });
  });

  it('keeps the line indents of a label (bullets) when it aligns the lines', async () => {
    // Sequence measures its labels as plain text today, so no indents reach the renderer; a
    // bullet item that wraps has a hanging indent on its second line (#1337 review).
    const font = { family: 'Arial', size: 16, weight: 400 };
    const bullets = layoutLabel('- one two three four', font, 60, tableMeasurer, {
      markup: 'markdown',
    });
    expect(bullets.indents[1]).toBeGreaterThan(0);
    const withBullets = (l: SequenceLayout): SequenceLayout => {
      const [first, ...rest] = l.messages;
      return {
        ...l,
        messages: [
          { ...first!, label: { ...first!.label!, text: bullets, width: bullets.width } },
          ...rest,
        ],
      };
    };
    const right = await alignedSvg('right', withBullets);
    const box = right.layout.messages[0]!.label!;
    const xs = texts(right.svg, 'messageText')[0]!.xs;
    // Each line, indent and all, ends at the right edge of the box.
    for (const [j, x] of xs.entries())
      expect(x + bullets.widths[j]! - bullets.indents[j]!).toBeCloseTo(box.x + box.width, 2);
    const left = await alignedSvg('left', withBullets);
    const at = left.layout.messages[0]!.label!.x;
    // The writer rounds each x to 0.01.
    const starts = texts(left.svg, 'messageText')[0]!.xs;
    expect(starts).toHaveLength(bullets.indents.length);
    for (const [j, x] of starts.entries()) expect(x).toBeCloseTo(at + bullets.indents[j]!, 2);
  });

  it('center is the default and draws each line centred', async () => {
    const centre = await alignedSvg('center');
    expect(centre.svg).toBe((await alignedSvg()).svg);
    expect(texts(centre.svg, 'messageText')[0]!.anchor).toBe('middle');
    expect(texts(centre.svg, 'noteText')[0]!.anchor).toBe('middle');
  });

  it('a one-line message keeps its centred text for every alignment', async () => {
    for (const align of ['left', 'right'] as const) {
      expect(texts((await alignedSvg(align)).svg, 'messageText')[1]!.anchor).toBe('middle');
    }
  });
});

describe('arrowheads and autonumber alignment (mermaid-js/mermaid-v13#1728, D924)', () => {
  async function renderClassic(source: string): Promise<string> {
    const theme = createTheme(await loadTheme('classic'), { diagram: diagramTheme });
    const config = {} as unknown as ResolvedConfig;
    const { model } = parseSequence(source);
    const ctx = {
      config,
      theme,
      units: pxProfile,
      warn: () => {},
      idPrefix: 's',
      version: '13',
    };
    const layout = layoutSequence(model, { ...ctx, measurer: tableMeasurer });
    const w = streamWriter();
    renderSequence(model, layout, ctx, w);
    return w.finish();
  }

  it('draws symmetric standard arrowheads for both LTR and RTL messages', async () => {
    const svg = await renderClassic('sequenceDiagram\n  A->>B: ltr\n  B-->>A: rtl');
    const heads = [...svg.matchAll(/<polygon class="arrowhead" points="([^"]+)"/g)].map((m) =>
      m[1]!.split(' ').map((pair) => pair.split(',').map(Number) as [number, number])
    );
    expect(heads).toHaveLength(2);
    for (const [top, tip, bottom] of heads) {
      // Base edge is vertical (not slanted by -1,0 vs 0,10) and symmetric around the tip's y.
      expect(top![0]).toBeCloseTo(bottom![0], 6);
      expect(Math.abs(top![1] - tip![1])).toBeCloseTo(Math.abs(bottom![1] - tip![1]), 6);
    }
  });

  it('centres sequence number badges on lifelines and connects lines with no gap across activations', async () => {
    const svg = await renderClassic(
      [
        'sequenceDiagram',
        '  autonumber',
        '  participant U',
        '  participant W',
        '  participant A',
        '  U->>+W: open',
        '  W->>A: request',
        '  activate W',
        '  W->>A: nested',
        '  deactivate W',
        '  W-->>-U: page',
      ].join('\n')
    );
    const lifelines = new Map(
      [...svg.matchAll(/<line class="actor-line" data-id="(\w+)"[^>]* x1="([^"]+)"/g)].map((m) => [
        m[1]!,
        Number(m[2]),
      ])
    );
    const messages = svg.split('<g class="message"').slice(1);
    expect(messages).toHaveLength(4);
    const expectedSenders = ['U', 'W', 'W', 'W'];
    messages.forEach((group, i) => {
      const cx = Number(/<circle class="sequenceNumberCircle"[^>]* cx="([^"]+)"/.exec(group)![1]);
      const r = Number(/<circle class="sequenceNumberCircle"[^>]* r="([^"]+)"/.exec(group)![1]);
      const x1 = Number(/<line class="messageLine\d"[^>]* x1="([^"]+)"/.exec(group)![1]);
      expect(cx, `message ${i + 1} badge cx`).toBe(lifelines.get(expectedSenders[i]!));
      // Line starts inside the opaque badge circle so it always meets the circle edge cleanly.
      expect(x1, `message ${i + 1} line x1`).toBeGreaterThanOrEqual(cx - r);
      expect(x1, `message ${i + 1} line x1`).toBeLessThanOrEqual(cx + r);
    });
  });
});

describe('ink over author fills in a dark theme (mermaid-js/mermaid#9451)', () => {
  type RawGlob = (
    pattern: string,
    options: { query: '?raw'; import: 'default'; eager: true }
  ) => Readonly<Record<string, string>>;
  const SOURCE = Object.values(
    (import.meta as ImportMeta & { glob: RawGlob }).glob(
      '../../../../e2e/diagrams/sequence/pr-check/should-render-ink-on-author-coloured-boxes-and-rects-in-dark-theme.mmd',
      { query: '?raw', import: 'default', eager: true }
    )
  )[0]!;

  async function renderDark(
    source: string,
    overrides: Readonly<Record<string, string>> = {},
    cssVariables = true
  ): Promise<string> {
    const theme = createTheme(await loadTheme('base'), {
      diagram: diagramTheme,
      cssVariables,
      themeVariables: {
        darkMode: true,
        background: 'rgb(26,26,27)',
        primaryColor: 'rgb(34,34,35)',
        primaryTextColor: 'rgba(250,250,250,0.92)',
        textColor: 'rgba(250,250,250,0.92)',
        ...overrides,
      },
    });
    const config = {} as unknown as ResolvedConfig;
    const { model } = parseSequence(source);
    const ctx = { config, theme, units: pxProfile, warn: () => {}, idPrefix: 's', version: '13' };
    const layout = layoutSequence(model, { ...ctx, measurer: tableMeasurer });
    const w = streamWriter();
    renderSequence(model, layout, ctx, w);
    return w.finish();
  }

  const fillOf = (tag: string): string | undefined => /fill="([^"]+)"/.exec(tag)?.[1];
  const message = (svg: string, label: string): string =>
    svg
      .split('<g class="message"')
      .slice(1)
      .find((group) => group.includes(`>${label}<`))!;

  it('gives an opaque box label an ink that reads on its fill and leaves a translucent one alone', async () => {
    const svg = await renderDark(SOURCE);
    const boxes = svg.slice(svg.indexOf('class="boxes"'), svg.indexOf('class="rects"'));
    const [opaque, translucent] = boxes.split('<g class="box"').slice(1);
    const textOf = (box: string) => fillOf(/<text[^>]*>/.exec(box)![0]);
    expect(textOf(opaque!)).toBe('#000000');
    expect(textOf(translucent!)).not.toBe('#000000');
  });

  it('gives messages over opaque rects a readable ink and keeps the theme ink elsewhere', async () => {
    const svg = await renderDark(SOURCE);
    for (const label of ['Welcome']) {
      const over = message(svg, label);
      expect(fillOf(/<text[^>]*class="messageText"[^>]*>/.exec(over)![0])).toBe(
        'var(--mermaid-signalTextColor,#000000)'
      );
      expect(over).toMatch(/<line[^>]*stroke="var\(--mermaid-signalColor,#000000\)"/);
    }
    for (const label of ['Translucent', 'Default inner', 'Plain']) {
      const kept = message(svg, label);
      expect(fillOf(/<text[^>]*class="messageText"[^>]*>/.exec(kept)![0])).not.toContain('#000000');
      expect(kept).not.toContain('stroke="var(--mermaid-signalColor,#000000)"');
    }
  });

  it('checks each message colour against an opaque rect fill, not nodeTextColor', async () => {
    const source = `sequenceDiagram
  participant A as Alice
  participant B as Bob
  rect rgb(0,0,0)
    A->>B: Dark
  end`;
    const blackSignals = await renderDark(source, {
      nodeTextColor: '#ffffff',
      signalColor: '#000000',
      signalTextColor: '#000000',
    });
    const over = message(blackSignals, 'Dark');
    expect(fillOf(/<text[^>]*class="messageText"[^>]*>/.exec(over)![0])).toBe(
      'var(--mermaid-signalTextColor,#ffffff)'
    );
    expect(over).toMatch(/<line[^>]*stroke="var\(--mermaid-signalColor,#ffffff\)"/);

    // Without CSS variables the readable correction is written as a literal.
    const literal = await renderDark(
      source,
      { nodeTextColor: '#ffffff', signalColor: '#000000', signalTextColor: '#000000' },
      false
    );
    const literalOver = message(literal, 'Dark');
    expect(fillOf(/<text[^>]*class="messageText"[^>]*>/.exec(literalOver)![0])).toBe('#ffffff');
    expect(literalOver).toMatch(/<line[^>]*stroke="#ffffff"/);

    const readableText = await renderDark(source, {
      nodeTextColor: '#ffffff',
      signalColor: '#000000',
      signalTextColor: '#ffedd5',
    });
    const mixed = message(readableText, 'Dark');
    expect(fillOf(/<text[^>]*class="messageText"[^>]*>/.exec(mixed)![0])).toBe('var(--_stc)');
    expect(mixed).toMatch(/<line[^>]*stroke="var\(--mermaid-signalColor,#ffffff\)"/);

    // An authored CSS expression has unknown channels, so it is kept as written.
    const css = 'var(--mermaid-primaryTextColor,#ffedd5)';
    const computed = await renderDark(source, {
      nodeTextColor: '#ffffff',
      textColor: '#000000',
      signalColor: css,
      signalTextColor: css,
    });
    const kept = message(computed, 'Dark');
    expect(fillOf(/<text[^>]*class="messageText"[^>]*>/.exec(kept)![0])).not.toContain('#ffffff');
    expect(kept).not.toMatch(/<line[^>]*stroke="var\(--mermaid-signalColor,#ffffff\)"/);
    expect(fillOf(/<text[^>]*class="messageText"[^>]*>/.exec(kept)![0])).toBe('var(--_stc)');
    expect(kept).toMatch(/<line[^>]*stroke="var\(--_sc\)"/);
  });
});
