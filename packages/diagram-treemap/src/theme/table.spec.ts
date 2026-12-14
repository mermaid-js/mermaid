/**
 * Treemap's own theme table (spec #428 T4, D406, D407): `cScalePeer<n>` derived from the
 * `cScale` slot by the `dark` trait, the title's colour and size under the `treemap` section.
 * Expected colours are v12 12.2.0's `getThemeVariables()` (probed once, written out by hand).
 * T5's oracle spec compares all eleven themes.
 */
import { createTheme, loadTheme, type Rgba, type ThemeName } from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { theme as table } from './table.ts';

const resolve = async (name: ThemeName, themeVariables?: Record<string, unknown>) =>
  createTheme(await loadTheme(name), {
    diagram: table,
    cssVariables: false,
    ...(themeVariables ? { themeVariables } : {}),
  });

/** Channels within 1.5 of `want` (v12 kept HSL fractions, v13 rounds to bytes). */
function near(got: Rgba | undefined, want: readonly number[]): void {
  expect(got).toBeDefined();
  for (let i = 0; i < 3; i++) expect(Math.abs(got![i]! - want[i]!)).toBeLessThanOrEqual(1.5);
}

describe('treemap theme table', () => {
  it('darkens each cScale slot by 10 HSL points in a light theme (v12 base, neutral)', async () => {
    const base = await resolve('base');
    near(base.rgba('cScalePeer0'), [255, 186, 43]); // hsl(40.59, 100%, 58.33%)
    near(base.rgba('cScalePeer11'), [255, 81, 43]); // hsl(10.59, 100%, 58.33%)
    const neutral = await resolve('neutral');
    near(neutral.rgba('cScalePeer0'), [60, 60, 60]); // hsl(0, 0%, 23.33%)
    near(neutral.rgba('cScalePeer1'), [218, 218, 218]); // hsl(0, 0%, 85.69%)
  });

  it('lightens them under a dark theme or darkMode (v12 dark, base with darkMode)', async () => {
    const dark = await resolve('classic-dark');
    near(dark.rgba('cScalePeer0'), [56, 58, 58]); // hsl(180, 1.59%, 22.35%)
    near(dark.rgba('cScalePeer3'), [84, 110, 118]); // hsl(194.4, 16.56%, 39.61%)
    const baseDark = await resolve('base', { darkMode: true });
    near(baseDark.rgba('cScalePeer0'), [145, 98, 0]); // hsl(40.59, 100%, 28.33%)
  });

  it('keeps an author cScalePeer<n> as v12 did', async () => {
    const t = await resolve('base', { cScalePeer3: '#123456' });
    expect(t.value('cScalePeer3')).toBe('#123456');
    near(t.rgba('cScalePeer2'), (await resolve('base')).rgba('cScalePeer2')!);
  });

  it('takes the title colour from titleColor and 14 px, set flat or under treemap (D407, D540)', async () => {
    const base = await resolve('neutral');
    expect(base.value('treemapTitleColor')).toBe(base.value('titleColor'));
    expect(base.number('treemapTitleFontSize')).toBe(14);
    for (const name of ['redux-color', 'neo-dark'] as const)
      expect((await resolve(name)).number('treemapTitleFontSize'), name).toBe(14);
    const nested = await resolve('neutral', {
      treemap: { titleColor: '#ff0000', titleFontSize: 20 },
    });
    expect(nested.value('treemapTitleColor')).toBe('#ff0000');
    expect(nested.number('treemapTitleFontSize')).toBe(20);
    const flat = await resolve('neutral', {
      treemapTitleColor: '#00ff00',
      treemap: { titleColor: '#ff0000' },
    });
    expect(flat.value('treemapTitleColor')).toBe('#00ff00');
  });

  it('keeps the title rules under a dark theme and darkMode, where rules.dark sits over light', async () => {
    // v12 12.2.0's titleColor in dark: #F9FFFE. Under base + darkMode the title follows core's
    // titleColor, whatever core derives there (T5's oracle compares it with v12's).
    const dark = await resolve('classic-dark');
    near(dark.rgba('treemapTitleColor'), [249, 255, 254]);
    expect(dark.value('treemapTitleColor')).toBe(dark.value('titleColor'));
    expect(dark.number('treemapTitleFontSize')).toBe(14);
    const baseDark = await resolve('base', { darkMode: true });
    expect(baseDark.value('treemapTitleColor')).toBe(baseDark.value('titleColor'));
    expect(baseDark.number('treemapTitleFontSize')).toBe(14);
  });

  it('gives leaf labels on the page scaleLabelColor in every theme (D898)', async () => {
    for (const name of [
      'default',
      'classic',
      'neutral',
      'dark',
      'classic-dark',
      'redux',
      'redux-dark-color',
      'neo-dark',
    ] as const) {
      const t = await resolve(name);
      expect(t.value('treemapLeafLabelColor'), name).toBe(t.value('scaleLabelColor'));
    }
  });

  it('gives a leaf inside a section scaleLabelColor, or black or white where that misses AA on its fill (D898)', async () => {
    const inks = async (
      name: Parameters<typeof resolve>[0],
      vars?: Parameters<typeof resolve>[1]
    ) => {
      const t = await resolve(name, vars);
      return Array.from({ length: 12 }, (_, i) => t.value(`cScaleLeafLabel${i}`));
    };
    // Every fill of these themes takes the theme's own ink.
    expect(new Set(await inks('base'))).toEqual(new Set(['#333333']));
    expect(new Set(await inks('classic-dark'))).toEqual(new Set(['#d3d3d3']));
    // neutral's darker greys and redux-dark's light slots need black.
    expect(new Set(await inks('neutral'))).toEqual(new Set(['#333333', '#000000']));
    expect(new Set(await inks('redux-dark'))).toEqual(new Set(['#e0dfdf', '#000000']));
    // redux-dark-color's fills are all bright: its light ink gives way on each.
    expect(new Set(await inks('redux-dark-color'))).toEqual(new Set(['#000000']));
    // An author's ink is taken as written, on every fill.
    expect(new Set(await inks('redux-dark-color', { treemapLeafLabelColor: '#fefefe' }))).toEqual(
      new Set(['#fefefe'])
    );
  });

  it("follows an author's scaleLabelColor, and is set flat or under treemap (D898, D540)", async () => {
    const follows = await resolve('default', { scaleLabelColor: '#123456' });
    expect(follows.value('treemapLeafLabelColor')).toBe('#123456');
    for (const name of ['default', 'redux-dark'] as const) {
      const nested = await resolve(name, { treemap: { leafLabelColor: '#ff0000' } });
      expect(nested.value('treemapLeafLabelColor'), name).toBe('#ff0000');
      expect(nested.value('cScaleLeafLabel0'), name).toBe('#ff0000');
      const flat = await resolve(name, {
        treemapLeafLabelColor: '#00ff00',
        treemap: { leafLabelColor: '#ff0000' },
      });
      expect(flat.value('treemapLeafLabelColor'), name).toBe('#00ff00');
    }
  });
});

describe('treemap theme table: the indigo family (D909)', () => {
  const SLOTS = Array.from({ length: 12 }, (_, i) => i);
  const slots = (t: Awaited<ReturnType<typeof resolve>>, name: string) =>
    SLOTS.map((i) => t.value(`${name}${i}`));
  const TOKENS = [
    'treemapSectionStrokeWidth',
    'treemapLeafStrokeWidth',
    'treemapSectionFillOpacity',
    'treemapSectionStrokeOpacity',
    'treemapLeafFillOpacity',
  ];

  it('default: pale sections and 26% leaves, outlined in the slot colour, opaque, 1.5 px', async () => {
    const t = await resolve('default');
    expect(t.value('treemapTinted')).toBe('true');
    expect(slots(t, 'treemapSectionFill')).toEqual(t.palette('bkgColorArray'));
    expect(slots(t, 'cScalePeer')).toEqual(t.palette('borderColorArray'));
    // mix(#ffffff, #e879f9, 26%) and mix(#ffffff, #2dd4bf, 26%).
    expect(slots(t, 'treemapLeafFill').slice(0, 2)).toEqual(['#f9dcfd', '#c8f4ee']);
    expect(TOKENS.map((n) => t.number(n))).toEqual([1.5, 1.5, 1, 1, 1]);
  });

  it('dark: sections 12% and leaves 34% of the slot colour in the page, the same outlines', async () => {
    const t = await resolve('dark');
    expect(t.palette('bkgColorArray')).toEqual([]);
    // mix(#13141f, #e879f9, 12%) and mix(#13141f, #e879f9, 34%).
    expect(t.value('treemapSectionFill0')).toBe('#2d2039');
    expect(t.value('treemapLeafFill0')).toBe('#5b3669');
    expect(slots(t, 'cScalePeer')).toEqual(t.palette('borderColorArray'));
    expect(TOKENS.map((n) => t.number(n))).toEqual([1.5, 1.5, 1, 1, 1]);
  });

  it('draws every label in textColor, or an author’s scaleLabelColor or leaf ink', async () => {
    for (const name of ['default', 'dark'] as const) {
      const t = await resolve(name);
      const ink = t.value('textColor');
      expect(t.value('treemapSectionLabelColor'), name).toBe(ink);
      expect(t.value('treemapLeafLabelColor'), name).toBe(ink);
      expect(new Set(slots(t, 'cScaleLeafLabel')), name).toEqual(new Set([ink]));
      expect(t.value('treemapTitleColor'), name).toBe(ink);
      const author = await resolve(name, { scaleLabelColor: '#123456' });
      expect(author.value('treemapSectionLabelColor'), name).toBe('#123456');
      expect(author.value('cScaleLeafLabel4'), name).toBe('#123456');
      const leaf = await resolve(name, { treemap: { leafLabelColor: '#ff0000' } });
      expect(leaf.value('cScaleLeafLabel4'), name).toBe('#ff0000');
      expect(leaf.value('treemapSectionLabelColor'), name).toBe(ink);
    }
  });

  it('an author’s cScale<n> or cScalePeer<n> still paints its slot', async () => {
    const t = await resolve('default', { cScale3: '#ff0000', cScalePeer5: '#00ff00' });
    expect(t.value('treemapSectionFill3')).toBe('#ff0000');
    expect(t.value('cScalePeer3')).toBe('#ff0000');
    // mix(#ffffff, #ff0000, 26%).
    expect(t.value('treemapLeafFill3')).toBe('#ffbdbd');
    expect(t.value('cScalePeer5')).toBe('#00ff00');
  });

  it('is off in every other family, whose tokens are v12’s widths and opacities', async () => {
    for (const name of ['redux-color', 'redux-dark', 'classic', 'classic-dark', 'neo'] as const) {
      const t = await resolve(name);
      expect(t.value('treemapTinted'), name).toBe('false');
      expect(
        TOKENS.map((n) => t.number(n)),
        name
      ).toEqual([2, 3, 0.6, 0.4, 0.3]);
    }
    // redux-color's peers are still its darkened cScale, not the outline palette.
    const redux = await resolve('redux-color');
    expect(redux.value('cScalePeer0')).not.toBe(redux.palette('borderColorArray')[0]);
  });
});
