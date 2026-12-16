import { describe, expect, it } from 'vitest';
import { assertInert } from '@mermaid-js/core/svg';
import { createMermaid } from './index.ts';
import { captureTitle } from './testing/title.ts';
import { DETECTORS } from '@mermaid-js/mermaid-base/internal';

// The timeline is a first-party type (#315): `timeline` goes to `@mermaid-js/diagram-timeline`
// through the generated registry, after `flowchart-v2` and before `gitGraph` as in v12.
const TEXT = [
  'timeline',
  '  title History of Social Media Platform',
  '  section 2002 - 2004',
  '    2002 : LinkedIn',
  '    2004 : Facebook : Google',
  '  section 2005 - 2006',
  '    2005 : YouTube',
  '    2006 : Twitter',
  '',
].join('\n');

const count = (svg: string, re: RegExp): number => svg.match(re)?.length ?? 0;

describe('timelines through the public API (#315)', () => {
  it('renders, where it was UNSUPPORTED_DIAGRAM before the port', async () => {
    const result = await createMermaid().render('t1', TEXT);
    expect(result.diagramType).toBe('timeline');
    expect(result.svg).toContain('aria-roledescription="timeline"');
    expect(result.svg).toContain('class="mermaid mermaid-timeline"');
    expect(count(result.svg, /class="taskWrapper"/g)).toBe(4);
    expect(count(result.svg, /class="eventWrapper"/g)).toBe(5);
    expect(result.svg).toContain('History of Social Media Platform');
    expect(result.warnings).toEqual([]);
    assertInert(result.svg);
  });

  it('renders synchronously once prepared, both directions', async () => {
    const m = createMermaid();
    await m.prepare(TEXT);
    expect(m.renderSync(TEXT).diagramType).toBe('timeline');
    const td = TEXT.replace('timeline', 'timeline TD');
    const { svg } = m.renderSync(td);
    expect(count(svg, /class="taskWrapper"/g)).toBe(4);
    expect(svg).not.toBe(m.renderSync(TEXT).svg);
  });

  it('keeps v12’s detector place, after flowchart-v2 and before gitGraph', () => {
    const types = DETECTORS.map((d) => d.type);
    expect(types.indexOf('timeline')).toBe(types.indexOf('flowchart-v2') + 1);
    expect(types.indexOf('gitGraph')).toBe(types.indexOf('timeline') + 1);
    const m = createMermaid();
    expect(m.detectType('  timeline TD\n  2002 : a')).toBe('timeline');
    // Case-sensitive, as v12's detector.
    expect(() => m.detectType('Timeline\n  2002 : a')).toThrow();
  });

  it('supports text and SVG (D931)', () => {
    const m = createMermaid();
    expect(m.supportsFormat('timeline', 'svg')).toBe(true);
    expect(m.supportsFormat('timeline', 'ascii')).toBe(true);
  });
});

/** The SVG of `text` with `config` in an init directive, and its warnings. */
describe('timeline label markup through the public API (D710, D711)', () => {
  it('draws the label tags and markdown strings, and other tags as text (#1440)', async () => {
    const src = [
      'timeline',
      '  2002 : <b>bold</b> and <i>italic</i> : <span>x</span>',
      '  2004 : "`**md**`"',
      '',
    ].join('\n');
    const result = await createMermaid().render('tm', src);
    expect(result.svg).toMatch(/font-weight="bold">bold<\/tspan>/);
    expect(result.svg).toContain('<tspan font-style="italic">italic</tspan>');
    expect(result.svg).not.toContain('&lt;b&gt;');
    expect(result.svg).not.toContain('**md**');
    expect(result.svg).toContain('&lt;span&gt;x&lt;/span&gt;');
    expect(result.warnings.map((w) => w.code)).toEqual(['HTML_NOT_RENDERED']);
    assertInert(result.svg);
  });
});

async function withInit(
  config: object,
  text = TEXT
): Promise<{ svg: string; warnings: unknown[] }> {
  const r = await createMermaid().render('tc', `%%{init: ${JSON.stringify(config)}}%%\n${text}`);
  return { svg: r.svg, warnings: [...r.warnings] };
}

/** The heights of the period boxes (`taskWrapper` paths). */
function periodHeights(svg: string): number[] {
  return [
    ...svg.matchAll(/class="taskWrapper"[^>]*><g[^>]*><path class="node-bkg" d="([^"]*)"/g),
  ].map((m) => {
    const ys = [...m[1]!.matchAll(/,(-?[\d.]+)/g)].map((n) => Number(n[1]));
    return Math.round((Math.max(...ys) - Math.min(...ys)) * 100) / 100;
  });
}

const viewBox = (svg: string): number[] =>
  (/viewBox="([^"]*)"/.exec(svg)?.[1] ?? '').split(' ').map(Number);

describe('timeline config (#315, spec #291 "Config")', () => {
  it('honours timeline.theme, over the top-level theme', async () => {
    const plain = await withInit({ theme: 'classic' });
    expect(plain.svg).not.toBe((await withInit({})).svg);
    expect((await withInit({ timeline: { theme: 'classic' } })).svg).toBe(plain.svg);
    expect((await withInit({ theme: 'classic-dark', timeline: { theme: 'classic' } })).svg).toBe(
      plain.svg
    );
  });
  it('takes v12’s effective values when a key is unset', async () => {
    const { svg } = await withInit({});
    // v12 12.2.0 with its default config merged: leftMargin 150, padding 50 (the renderer's
    // fallback; the schema has no default), useMaxWidth true, disableMulticolor false.
    const explicit = await withInit({
      timeline: { leftMargin: 150, padding: 50, useMaxWidth: true, disableMulticolor: false },
      fontSize: 16,
    });
    expect(explicit.svg).toBe(svg);
    expect(svg).toContain('width="100%"');
  });

  it('honours leftMargin, padding and useMaxWidth', async () => {
    const base = (await withInit({})).svg;
    const margin = (await withInit({ timeline: { leftMargin: 300 } })).svg;
    expect(margin).not.toBe(base);
    const [x, y, w, h] = viewBox(base);
    const padded = viewBox((await withInit({ timeline: { padding: 10 } })).svg);
    [x! + 40, y! + 40, w! - 80, h! - 80].forEach((v, i) => expect(padded[i]).toBeCloseTo(v, 6));
    const fixed = (await withInit({ timeline: { useMaxWidth: false } })).svg;
    expect(fixed).not.toContain('width="100%"');
    expect(fixed).toContain(`width="${w}"`);
  });

  it('honours disableMulticolor: periods with no sections share slot 0', async () => {
    const plain = 'timeline\n  2002 : a\n  2004 : b\n  2006 : c\n';
    const slots = (svg: string): string[] =>
      [...svg.matchAll(/data-color-id="([^"]*)"/g)].map((m) => m[1]!);
    expect(new Set(slots((await withInit({}, plain)).svg)).size).toBe(3);
    expect(
      new Set(slots((await withInit({ timeline: { disableMulticolor: true } }, plain)).svg))
    ).toEqual(new Set(['color-0']));
  });

  it('honours the top-level fontSize as v12 did: it adds 0.55 font sizes to every box', async () => {
    // v12 `drawNode`: height = text + conf.fontSize × 1.1 × 0.5 + padding; the text itself is
    // drawn at themeVariables.fontSize.
    const base = periodHeights((await withInit({ theme: 'classic' })).svg);
    const big = periodHeights((await withInit({ theme: 'classic', fontSize: 36 })).svg);
    expect(big.map((h, i) => Math.round((h - base[i]!) * 100) / 100)).toEqual([11, 11, 11, 11]);
  });

  it.each([
    ['diagramMarginX', 7],
    ['diagramMarginY', 7],
    ['width', 999],
    ['height', 999],
    ['boxMargin', 99],
    ['boxTextMargin', 99],
    ['noteMargin', 99],
    ['messageMargin', 99],
    ['messageAlign', 'left'],
    ['bottomMarginAdj', 99],
    ['rightAngles', true],
    ['taskFontSize', 40],
    ['taskFontFamily', 'serif'],
    ['taskMargin', 99],
    ['activationWidth', 99],
    ['textPlacement', 'tspan'],
    ['actorColours', ['#123456']],
    ['sectionColours', ['#123456']],
    ['useWidth', 99],
  ])('ignores %s, which v12’s timeline never read', async (key, value) => {
    const base = await withInit({});
    const set = await withInit({ timeline: { [key]: value } });
    expect(set.svg).toBe(base.svg);
    expect(set.warnings).toEqual([]);
  });

  it('warns that sectionFills was removed and draws as without it (#1293, D708)', async () => {
    const base = await withInit({});
    const set = await withInit({ timeline: { sectionFills: ['#123456'] } });
    expect(set.svg).toBe(base.svg);
    expect(set.warnings).toEqual([
      expect.objectContaining({ code: 'CONFIG_REMOVED_KEY', path: 'timeline.sectionFills' }),
    ]);
  });

  it('takes a numbered cScale override', async () => {
    const { svg } = await withInit({ theme: 'classic', themeVariables: { cScale0: '#123456' } });
    expect(svg).toContain('#123456');
  });

  // v12's redux timeline paint ignores the palettes (D227, D257); v12's default theme was
  // `default`, v13's is `redux-color`.
  const SCALES = {
    cScale: Array(12).fill('#123456'),
    cScaleLabel: Array(12).fill('#234567'),
    cScaleInv: Array(12).fill('#345678'),
  };

  it.each(['redux-color', 'redux', 'redux-dark', 'redux-dark-color'])(
    'changes nothing in %s with cScale, cScaleLabel and cScaleInv overrides',
    async (theme) => {
      const base = await withInit({ theme });
      const set = await withInit({ theme, themeVariables: SCALES });
      expect(set.svg).toBe(base.svg);
      expect(set.warnings).toEqual([]);
    }
  );

  it.each(['default', undefined, 'dark', 'auto'] as const)(
    'honours cScale and cScaleLabel overrides when theme is %s (#9377)',
    async (theme) => {
      const source = [
        'timeline',
        '  title History of Social Media Platform',
        '    2002 : LinkedIn',
        '    2004 : Facebook : Google',
        '    2005 : YouTube',
        '    2006 : Twitter',
        '',
      ].join('\n');
      const config = {
        ...(theme === undefined ? {} : { theme }),
        themeVariables: {
          cScale0: '#ff0000',
          cScaleLabel0: '#ffffff',
          cScale1: '#00ff00',
          cScale2: '#0000ff',
          cScaleLabel2: '#ffffff',
        },
      };
      const { svg, warnings } = await withInit(config, source);
      expect(warnings).toEqual([]);
      const boxes = boxColours(svg, 'light');
      const ink = theme === 'dark' ? '#e8e9f7' : '#1f2240';
      // 2002 + LinkedIn (slot 0), 2004 + Facebook + Google (slot 1), 2005 + YouTube (slot 2),
      // 2006 + Twitter (slot 3, untouched default tint).
      expect(boxes.slice(0, 7)).toEqual([
        ['#ff0000', '#ffffff'],
        ['#ff0000', '#ffffff'],
        ['#00ff00', ink],
        ['#00ff00', ink],
        ['#00ff00', ink],
        ['#0000ff', '#ffffff'],
        ['#0000ff', '#ffffff'],
      ]);
      expect(boxes[7]![0]).not.toBe('#ff0000');
      expect(boxes[7]![1]).toBe(ink);
      if (theme === 'auto') {
        const darkBoxes = boxColours(svg, 'dark');
        expect(darkBoxes[0]).toEqual(['#ff0000', '#ffffff']);
        expect(darkBoxes[2]).toEqual(['#00ff00', '#e8e9f7']);
        expect(darkBoxes[5]).toEqual(['#0000ff', '#ffffff']);
        expect(darkBoxes[7]![1]).toBe('#e8e9f7');
      }
    }
  );

  it('recolours fills, text and rules in classic with the same overrides', async () => {
    const { svg } = await withInit({ theme: 'classic', themeVariables: SCALES });
    expect(svg).toMatch(/class="node-bkg"[^>]*fill="#123456"/);
    expect(svg).toMatch(/<text [^>]*fill="#234567"/);
    expect(svg).toMatch(/class="node-line-[-\d]+"[^>]*stroke="#345678"/);
  });

  it.each(['neo', 'neo-dark'])('takes only cScaleLabel in %s (gradient boxes)', async (theme) => {
    const base = await withInit({ theme });
    const label = await withInit({ theme, themeVariables: { cScaleLabel: SCALES.cScaleLabel } });
    expect(label.svg).not.toBe(base.svg);
    expect(label.svg).toMatch(/<text [^>]*fill="#234567"/);
    const rest = { cScale: SCALES.cScale, cScaleInv: SCALES.cScaleInv };
    expect((await withInit({ theme, themeVariables: rest })).svg).toBe(base.svg);
  });
});

/** `[fill, text]` of each box, with every CSS variable resolved for one colour scheme. */
function boxColours(svg: string, scheme: 'light' | 'dark'): [string, string][] {
  const decls = (css: string): Map<string, string> =>
    new Map([...css.matchAll(/(--_[\w-]+):(var\([^;{}]*\)|[^;{}]*)/g)].map((m) => [m[1]!, m[2]!]));
  const sheet = /<style>([^<]*)<\/style>/.exec(svg)?.[1] ?? '';
  const [light = '', dark = ''] = sheet.split('@media (prefers-color-scheme:dark)');
  const vars = new Map([
    ...decls(/<svg [^>]*style="([^"]*)"/.exec(svg)?.[1] ?? ''),
    ...decls(light),
    ...(scheme === 'dark' ? decls(dark) : []),
  ]);
  const resolve = (v: string): string => {
    const alias = /^var\((--_[\w-]+)\)$/.exec(v);
    if (alias) return resolve(vars.get(alias[1]!) ?? '');
    const pub = /^var\(--mermaid-[\w-]+,(.*)\)$/.exec(v);
    return pub ? resolve(pub[1]!) : v;
  };
  return [
    ...svg.matchAll(/<path class="node-bkg" [^>]*fill="([^"]*)"[^>]*\/><text [^>]*fill="([^"]*)"/g),
  ].map((m) => [resolve(m[1]!), resolve(m[2]!)]);
}

describe("timeline under theme: 'auto' (spec #291 T4)", () => {
  it('paints a palette box’s text from the same scheme as its fill, in light and dark', async () => {
    const { svg } = await withInit({ theme: 'auto' }, 'timeline\n section A\n 2002 : a\n');
    const light = boxColours(svg, 'light');
    expect(light).toHaveLength(3);
    // The default's tint and outline (D909): the slot's pale fill, the label in textColor, as
    // without `auto`.
    expect(light).toEqual([
      ['#fdf4ff', '#1f2240'],
      ['#fdf4ff', '#1f2240'],
      ['#fdf4ff', '#1f2240'],
    ]);
    const plain = await withInit({ theme: 'default' }, 'timeline\n section A\n 2002 : a\n');
    expect(boxColours(plain.svg, 'light')).toEqual(light);
    // Both are variables, so the pair switches together to what `theme: dark` draws.
    const night = await withInit({ theme: 'dark' }, 'timeline\n section A\n 2002 : a\n');
    expect(boxColours(svg, 'dark')).toEqual(boxColours(night.svg, 'light'));
    expect(boxColours(svg, 'dark')[0]).toEqual([
      'color-mix(in srgb,var(--_bg) 84%,#e879f9)',
      '#e8e9f7',
    ]);
  });

  it('keeps live paint where the fill is live: the pair switches together', async () => {
    const { svg } = await withInit(
      { theme: 'auto', themeVariables: { borderColorArray: [], bkgColorArray: [] } },
      'timeline\n section A\n 2002 : a\n'
    );
    const light = boxColours(svg, 'light');
    const dark = boxColours(svg, 'dark');
    expect(light[0]).not.toEqual(dark[0]);
    expect(new Set(light.map(([fill]) => fill)).size).toBe(1);
    // `dark`'s nodeBorder.
    expect(dark[0]![1]).toBe('#8a8ff5');
  });
});

describe('timeline title precedence (D218)', () => {
  const FM = '---\ntitle: From front matter\n---\n';
  const draw = async (text: string): Promise<string | undefined> => {
    const m = createMermaid();
    const title = await captureTitle(m, 'timeline-title');
    await m.render('tt', text);
    return title();
  };

  it('draws a non-empty in-text title over the front-matter title', async () => {
    expect(await draw(`${FM}timeline\n  title In text\n  2002 : a\n`)).toBe('In text');
  });

  it('falls back to the front-matter title when the in-text title is blank', async () => {
    expect(await draw(`${FM}timeline\n  title  \n  2002 : a\n`)).toBe('From front matter');
    expect(await draw(`${FM}timeline\n  title In text\n  title   \n  2002 : a\n`)).toBe(
      'From front matter'
    );
  });

  it('draws no title for a blank in-text title without front matter', async () => {
    expect(await draw('timeline\n  title  \n  2002 : a\n')).toBeUndefined();
    expect(await draw(`${FM}timeline\n  2002 : a\n`)).toBe('From front matter');
  });
});

describe('timelineLabelOffset as a multiple of the padding', () => {
  it('works through initialize, not through a directive (core drops `*` there)', async () => {
    const vars = { themeVariables: { timelineLabelOffset: '2 * padding' } };
    const base = (await withInit({})).svg;
    expect((await withInit(vars)).svg).toBe(base);
    const m = createMermaid();
    m.initialize(vars);
    expect((await m.render('tc', `%%{init: {}}%%\n${TEXT}`)).svg).not.toBe(base);
  });
});

describe('timeline config it cannot honour (pitfall 22)', () => {
  it.each([
    ['timeline.leftMargin', { timeline: { leftMargin: -5 } }],
    ['timeline.leftMargin', { timeline: { leftMargin: 'wide' } }],
    ['timeline.padding', { timeline: { padding: -1 } }],
    ['timeline.padding', { timeline: { padding: 'x' } }],
    ['fontSize', { fontSize: -2 }],
    ['fontSize', { fontSize: 'big' }],
  ])('warns that %s is ignored and draws the default', async (path, config) => {
    const set = await withInit(config);
    expect(set.svg).toBe((await withInit({})).svg);
    expect(set.warnings).toEqual([
      expect.objectContaining({ code: 'TIMELINE_CONFIG_IGNORED', path }),
    ]);
    const m = createMermaid();
    m.initialize(config as never);
    const init = await m.render('tc', TEXT);
    expect(init.warnings).toEqual([
      expect.objectContaining({ code: 'TIMELINE_CONFIG_IGNORED', path }),
    ]);
  });

  it('takes 0 and fractions without a warning', async () => {
    expect((await withInit({ timeline: { leftMargin: 0, padding: 2.5 } })).warnings).toEqual([]);
  });
});
