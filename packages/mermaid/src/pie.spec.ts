import { describe, expect, it } from 'vitest';
import { assertInert } from '@mermaid-js/core/svg';
import { createMermaid, UnsupportedFormatError } from './index.ts';
import { DETECTORS } from '@mermaid-js/mermaid-base/internal';

// The pie chart is a first-party type (#325): `pie` goes to `@mermaid-js/diagram-pie` through
// the generated registry, right after `info` as in v12's detector order.
const TEXT = 'pie title Pets\n  "Dogs" : 386\n  "Cats" : 85\n  "Rats" : 15\n';

async function withInit(config: object): Promise<{ svg: string }> {
  const r = await createMermaid().render('pc', `%%{init: ${JSON.stringify(config)}}%%\n${TEXT}`);
  return { svg: r.svg };
}

const rejection = (p: Promise<unknown>): Promise<unknown> =>
  p.then(
    () => undefined,
    (x: unknown) => x
  );

describe('pie charts through the public API (#325)', () => {
  it('renders, where it was UNSUPPORTED_DIAGRAM before the port', async () => {
    const m = createMermaid();
    const result = await m.render('p1', TEXT);
    expect(result.diagramType).toBe('pie');
    expect(result.svg).toContain('aria-roledescription="pie"');
    expect(result.svg).toContain('class="mermaid mermaid-pie"');
    expect(result.svg.match(/class="pieCircle"/g)).toHaveLength(3);
    expect(result.svg).toContain('Pets');
    expect(result.warnings).toEqual([]);
    assertInert(result.svg);
  });

  it('renders markdown strings in the legend and the title (D225)', async () => {
    const m = createMermaid();
    const md = await m.render(
      'p5',
      'pie title "`**Bold** title`"\n  "`*it* x`" : 1\n  "**plain**" : 1\n'
    );
    // No backtick is drawn (the AST ids keep the label as written).
    expect(md.svg).not.toMatch(/>[^<]*`/);
    expect(md.svg).toMatch(/<tspan[^>]*font-weight="bold"[^>]*>Bold<\/tspan>/);
    expect(md.svg).toMatch(/<tspan[^>]*font-style="italic"[^>]*>it<\/tspan>/);
    // Not a markdown string: the stars stay.
    expect(md.svg).toContain('**plain**');
    assertInert(md.svg);
  });

  it('renders synchronously once prepared', async () => {
    const m = createMermaid();
    await m.prepare(TEXT);
    expect(m.renderSync(TEXT).diagramType).toBe('pie');
  });

  it('keeps v12’s detector place, after info', () => {
    const types = DETECTORS.map((d) => d.type);
    expect(types.indexOf('pie')).toBe(types.indexOf('info') + 1);
    expect(createMermaid().detectType('  pie showData\n"a": 1')).toBe('pie');
  });

  it('honours the pie config section over its generated defaults', async () => {
    const m = createMermaid();
    // Each slice path's arcs: one by default (donutHole 0), outer and inner for a donut.
    const arcs = (svg: string): number[] =>
      [...svg.matchAll(/<path\b[^>]*class="pieCircle"[^>]*>/g)].map(
        (p) => (/\sd="([^"]*)"/.exec(p[0])?.[1] ?? '').match(/A/g)?.length ?? 0
      );
    expect(arcs((await m.render('p3', TEXT)).svg)).toEqual([1, 1, 1]);
    const donut = '%%{init: {"pie": {"donutHole": 0.5}}}%%\n' + TEXT;
    expect(arcs((await m.render('p3', donut)).svg)).toEqual([2, 2, 2]);
  });

  it('takes a themeVariables pie colour', async () => {
    const m = createMermaid();
    m.initialize({ themeVariables: { pie1: '#123456' } });
    expect((await m.render('p4', TEXT)).svg).toContain('#123456');
  });

  it('supports svg only: ascii is refused with UnsupportedFormatError (D216)', async () => {
    const m = createMermaid();
    expect(m.supportsFormat('pie', 'svg')).toBe(true);
    expect(m.supportsFormat('pie', 'ascii')).toBe(false);
    const e = await rejection(m.render('p5', TEXT, { format: 'ascii' }));
    expect(e).toBeInstanceOf(UnsupportedFormatError);
    expect((e as UnsupportedFormatError).diagramType).toBe('pie');
  });
});

describe('pie config (#325)', () => {
  it('honours pie.theme, over the top-level theme', async () => {
    const plain = await withInit({ theme: 'classic' });
    expect(plain.svg).not.toBe((await withInit({})).svg);
    expect((await withInit({ pie: { theme: 'classic' } })).svg).toBe(plain.svg);
    expect((await withInit({ theme: 'classic-dark', pie: { theme: 'classic' } })).svg).toBe(
      plain.svg
    );
  });
});

describe('an empty pie in the default themes (D909)', () => {
  const EMPTY = 'pie title Nothing yet\n  "A" : 0\n  "B" : 0\n';
  /** The outer circle's stroke of `text` rendered with literal colours under `config`. */
  const outer = async (config: Record<string, unknown>, text = EMPTY): Promise<string> => {
    const m = createMermaid();
    m.initialize({ ...config, output: { cssVariables: false } } as never);
    const { svg } = await m.render('pe', text);
    return /<circle class="pieOuterCircle"[^>]*stroke="([^"]*)"/.exec(svg)![1]!;
  };

  it('shows the circle in the border colour where no slice is drawn', async () => {
    expect(await outer({ theme: 'default' })).toBe('#6a6fdc');
    expect(await outer({ theme: 'dark' })).toBe('#8a8ff5');
    // A pie with slices keeps no outer circle.
    expect(await outer({ theme: 'default' }, TEXT)).toBe('transparent');
  });

  it('takes the author’s outer circle colour on an empty pie', async () => {
    const config = { theme: 'default', themeVariables: { pieOuterStrokeColor: '#00ff00' } };
    expect(await outer(config)).toBe('#00ff00');
  });

  it('draws what the other themes always drew', async () => {
    expect(await outer({ theme: 'redux-color' })).toBe(await outer({ theme: 'redux-color' }, TEXT));
  });
});
