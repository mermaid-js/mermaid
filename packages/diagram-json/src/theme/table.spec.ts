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

  it('gives a dark box its own key, number and boolean hues, not one ink for all', async () => {
    const { svg } = await renderJsonForTest('json\n{"k":1,"b":true}', {
      cssVariables: false,
      config: { theme } as never,
    });
    const boxFill = attr(/<rect class="json-box-outline"[^>]*>/.exec(svg)![0], 'fill')!;
    const dark = ratio(boxFill, '#000000') < ratio(boxFill, '#ffffff');
    const fill = (cls: string): string =>
      attr(new RegExp(`<text class="json-[^"]*${cls}"[^>]*>`).exec(svg)![0], 'fill')!;
    if (dark) expect(new Set([fill('key'), fill('number'), fill('boolean')]).size).toBe(3);
  });
});
