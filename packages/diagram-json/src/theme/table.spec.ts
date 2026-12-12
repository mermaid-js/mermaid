import { contrastRatio, parseColor, THEME_NAMES } from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { renderJsonForTest } from '../render/harness.ts';

/**
 * Every theme draws the JSON diagram readably (#1529, D795): each text colour reaches AA (4.5:1)
 * against the box fill, and the header text against the header fill of every depth, through the
 * render harness with literal colours. Nothing here names a theme in the diagram: the themes are
 * only the loop.
 */
const DEPTHS = 14; // past the 12 slots, so the repeat is covered too

const nest = (depth: number): string =>
  depth === 0
    ? '{ "s": "x", "n": 1, "b": true, "z": null }'
    : `{ "s": "x", "n": 1, "b": true, "z": null, "k": ${nest(depth - 1)} }`;

const attr = (tag: string, name: string): string | undefined =>
  new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1];

const ratio = (a: string, b: string): number => {
  const [x, y] = [parseColor(a), parseColor(b)];
  if (!x || !y) throw new Error(`not a colour: ${a} / ${b}`);
  return contrastRatio(x, y);
};

describe.each(THEME_NAMES)('theme %s (#1529)', (theme) => {
  it('reads at 4.5:1 on the box and on every header fill', async () => {
    const { svg } = await renderJsonForTest(`json\n${nest(DEPTHS)}`, {
      cssVariables: false,
      config: { theme } as never,
    });
    const boxFill = attr(/<rect class="json-box-outline"[^>]*>/.exec(svg)![0], 'fill')!;
    const texts = [...svg.matchAll(/<text class="json-(?:key|value)[^"]*"[^>]*>/g)].map(
      (m) => m[0]
    );
    expect(texts.length).toBeGreaterThan(40);
    for (const t of texts) {
      expect(ratio(attr(t, 'fill')!, boxFill), `${t} on ${boxFill}`).toBeGreaterThanOrEqual(4.5);
    }
    const fills = [...svg.matchAll(/<path class="json-header-bkg"[^>]*>/g)].map(
      (m) => attr(m[0], 'fill')!
    );
    const inks = [...svg.matchAll(/<text class="json-header"[^>]*>/g)].map(
      (m) => attr(m[0], 'fill')!
    );
    expect(fills.length).toBe(DEPTHS);
    expect(inks.length).toBe(DEPTHS);
    fills.forEach((bkg, i) => {
      expect(ratio(inks[i]!, bkg), `header ${inks[i]} on ${bkg}`).toBeGreaterThanOrEqual(4.5);
    });
  });

  it('draws the collapsed marker at 3:1 on the box (D832)', async () => {
    const { svg } = await renderJsonForTest(
      'json\n{"a":{"b":1},"c":{"d":2}}\na@{ view: collapsed }',
      {
        cssVariables: false,
        config: { theme } as never,
      }
    );
    const boxFill = attr(/<rect class="json-box-outline"[^>]*>/.exec(svg)![0], 'fill')!;
    const dots = [...svg.matchAll(/<circle class="json-collapsed-dot"[^>]*>/g)].map(
      (m) => attr(m[0], 'fill')!
    );
    expect(dots).toHaveLength(3);
    for (const d of dots) expect(ratio(d, boxFill), `${d} on ${boxFill}`).toBeGreaterThanOrEqual(3);
  });

  it("draws a stub's collapsed marker at 3:1 on its header fill (D832, D834)", async () => {
    const { svg } = await renderJsonForTest(
      'json\nl[0]@{ view: collapsed }\n{"l":[{"a":1},{"b":2}]}',
      { cssVariables: false, config: { theme } as never }
    );
    const stub = svg.slice(svg.indexOf('<g class="json-box" data-id="l[0]"'));
    const fill = attr(/<path class="json-header-bkg"[^>]*>/.exec(stub)![0], 'fill')!;
    const dots = [...stub.matchAll(/<circle class="json-collapsed-dot"[^>]*>/g)].map(
      (m) => attr(m[0], 'fill')!
    );
    expect(dots).toHaveLength(3);
    for (const d of dots) expect(ratio(d, fill), `${d} on ${fill}`).toBeGreaterThanOrEqual(3);
  });

  it('gives a dark box its own key, number and boolean hues, not one ink for all', async () => {
    const { svg } = await renderJsonForTest('json\n{"k":1,"b":true,"z":null,"o":{"x":1}}', {
      cssVariables: false,
      config: { theme } as never,
    });
    const boxFill = attr(/<rect class="json-box-outline"[^>]*>/.exec(svg)![0], 'fill')!;
    const dark = ratio(boxFill, '#000000') < ratio(boxFill, '#ffffff');
    const fill = (cls: string): string =>
      attr(new RegExp(`<text class="json-[^"]*${cls}"[^>]*>`).exec(svg)![0], 'fill')!;
    if (dark) {
      const hues = ['key', 'number', 'boolean', 'null', 'summary'].map(fill);
      expect(new Set(hues).size).toBe(5);
    }
  });
});

describe('the port dot (#1529, D845)', () => {
  it.each(['redux-color', 'redux-dark-color'])(
    'is filled as the box is, under %s',
    async (theme) => {
      const { svg } = await renderJsonForTest('json\n{"a":{"b":1}}', {
        cssVariables: false,
        config: { theme } as never,
      });
      const boxFill = attr(/<rect class="json-box-outline"[^>]*>/.exec(svg)![0], 'fill')!;
      const dot = attr(/<circle class="json-port"[^>]*>/.exec(svg)![0], 'fill')!;
      expect(dot).toBe(boxFill);
    }
  );

  it('keeps the dark values of the dark rules', async () => {
    const { svg } = await renderJsonForTest('json\n{"k":1,"b":true,"z":null,"o":{"x":1}}', {
      cssVariables: false,
      config: { theme: 'redux-dark' } as never,
    });
    const ink = (cls: string): string | undefined =>
      attr(new RegExp(`<text class="json-[^"]*${cls}"[^>]*>`).exec(svg)![0], 'fill');
    expect(['key', 'number', 'boolean', 'null', 'summary'].map(ink)).toEqual([
      '#a5b4fc',
      '#fdba74',
      '#5eead4',
      '#a8a5be',
      '#b4b2c6',
    ]);
  });
});

describe('jsonHeaderTextColor (D837)', () => {
  it('is the header text, primaryTextColor unless the author sets it', async () => {
    const header = (svg: string): string | undefined =>
      attr(/<text class="json-header"[^>]*>/.exec(svg)![0], 'fill');
    const text = '---\ntitle: Root\n---\njson\n{ "a": { "b": 1 } }';
    const plain = await renderJsonForTest(text, {
      cssVariables: false,
      config: { themeVariables: { primaryTextColor: '#101010' } } as never,
    });
    expect(header(plain.svg)).toBe('#101010');
    const own = await renderJsonForTest(text, {
      cssVariables: false,
      config: { themeVariables: { jsonHeaderTextColor: '#202020' } } as never,
    });
    expect(header(own.svg)).toBe('#202020');
  });
});

describe('the default themes (D909)', () => {
  it('puts the rows on the page colour; only a header is filled', async () => {
    for (const theme of ['default', 'dark']) {
      const { svg } = await renderJsonForTest('json\n{ "a": 1, "b": { "c": 2 } }', {
        cssVariables: false,
        config: { theme } as never,
      });
      const box = attr(/<rect class="json-box-outline"[^>]*>/.exec(svg)![0], 'fill');
      expect(box, theme).toBe(theme === 'default' ? '#ffffff' : '#13141f');
    }
  });
});
