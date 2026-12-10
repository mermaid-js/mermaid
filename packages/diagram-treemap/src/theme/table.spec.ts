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

  it('lightens them under a dark theme or darkMode (dark, base with darkMode)', async () => {
    const dark = await resolve('dark');
    near(dark.rgba('cScalePeer0'), [212, 214, 248]); // lightenHsl(#a9adf0, 10%)
    near(dark.rgba('cScalePeer3'), [254, 253, 255]); // lightenHsl(#dbcaff, 10%)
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
    // `dark` theme titleColor: #a3a7c6 (D907). Under base + darkMode the title follows core's
    // titleColor, whatever core derives there.
    const dark = await resolve('dark');
    near(dark.rgba('treemapTitleColor'), [163, 167, 198]);
    expect(dark.value('treemapTitleColor')).toBe(dark.value('titleColor'));
    expect(dark.number('treemapTitleFontSize')).toBe(14);
    const baseDark = await resolve('base', { darkMode: true });
    expect(baseDark.value('treemapTitleColor')).toBe(baseDark.value('titleColor'));
    expect(baseDark.number('treemapTitleFontSize')).toBe(14);
  });

  it('gives leaf labels on the page scaleLabelColor in every theme (D898)', async () => {
    for (const name of [
      'default',
      'neutral',
      'dark',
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
    expect(new Set(await inks('default'))).toEqual(new Set(['#1f2240']));
    // neutral's darker greys and redux-dark's light slots need black.
    expect(new Set(await inks('neutral'))).toEqual(new Set(['#333333', '#000000']));
    expect(new Set(await inks('redux-dark'))).toEqual(new Set(['#e0dfdf', '#000000']));
    // dark and redux-dark-color's fills are all bright: their light ink gives way on each (D907).
    expect(new Set(await inks('dark'))).toEqual(new Set(['#000000']));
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
