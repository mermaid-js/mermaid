/**
 * State's own theme variables (spec #414 T3, D331, D337): the composite-state backgrounds of
 * #192 (D120, D126) live in the plugin's table, keyed by family, and resolve through
 * `createTheme` as in v12.
 */
import type { DiagramPlugin } from '@mermaid-js/core';
import {
  THEME_NAMES,
  THEME_VARIABLES,
  contrastRatio,
  createTheme,
  loadTheme,
  parseColor,
} from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { state } from '../plugin.ts';

const { theme: table }: Pick<DiagramPlugin, 'id' | 'theme'> = state;
const OWN = [
  'compositeBackground',
  'compositeTitleBackground',
  'altBackground',
  'stateLabelColor',
  'compositeTitleColor',
  'stateEdgeLabelBackground',
  'stateEdgeLabelColor',
  'stateBkg',
  'transitionColor',
  'transitionLabelColor',
  'stateCompositePalette',
  'stateChoiceRadius',
  'stateEmbedFrameBkg',
];

const themed = async (name: string, themeVariables?: Record<string, unknown>) =>
  createTheme(await loadTheme(name as 'default'), {
    diagram: table,
    themeVariables,
    cssVariables: false,
  });

describe('the state theme table (#414 T3)', () => {
  it('owns its variables; core no longer names them', () => {
    expect(Object.keys(table.vars).sort()).toEqual([...OWN].sort());
    for (const name of OWN) expect(THEME_VARIABLES[name], name).toBeUndefined();
  });

  // v12 12.2.0 theme-*.js: the redux themes pin both; the classic ones derive the title strip
  // from mainBkg and give altBackground a literal (base: tertiaryColor). neo-dark: D189.
  it.each([
    ['redux', '#f9f9fb', '#f9f9fb'],
    ['redux-color', '#f9f9fb', '#f9f9fb'],
    ['redux-dark', '#16141f', '#16141f'],
    ['redux-dark-color', '#16141f', '#16141f'],
    ['classic', '#ececff', '#f0f0f0'],
    ['classic-dark', '#1f2020', '#555555'],
    // D909: the box fill in `default`; `dark` keeps redux's strip.
    ['default', '#f0f1fe', '#f9f9fb'],
    ['dark', '#16141f', '#16141f'],
    ['forest', '#cde498', '#f0f0f0'],
    ['neutral', '#eeeeee', '#f4f4f4'],
    ['base', '#fff4dd', '#f6f9ff'],
    ['neo', '#ffffff', '#f0f0f0'],
    ['neo-dark', '#2a2020', '#404040'],
  ] as const)('%s: compositeTitleBackground %s, altBackground %s', async (name, title, alt) => {
    const t = await themed(name);
    expect(t.value('compositeTitleBackground')).toBe(title);
    expect(t.value('altBackground')).toBe(alt);
  });

  // D126: v12's compositeBackground is the theme background, except on the dark redux themes.
  it.each([
    ['redux', '#ffffff'],
    ['redux-color', '#ffffff'],
    ['redux-dark', '#16141f'],
    ['redux-dark-color', '#16141f'],
    ['classic', '#ffffff'],
    ['classic-dark', '#333333'],
    ['default', '#ffffff'],
    ['dark', '#16141f'],
    ['forest', '#ffffff'],
    ['neutral', '#ffffff'],
    ['base', '#f4f4f4'],
    ['neo', '#ffffff'],
    ['neo-dark', '#333333'],
  ] as const)('%s: compositeBackground %s (D126)', async (name, body) => {
    expect((await themed(name)).value('compositeBackground')).toBe(body);
  });

  it('derives the body from background, the classic strip from mainBkg, base nesting from tertiaryColor', async () => {
    const body = await themed('forest', { background: '#abcdef' });
    expect(body.value('compositeBackground')).toBe('#abcdef');
    // `default` keeps v12's `#ffffff` body under a `background` override (`canvasBkg`, D656).
    const kept = await themed('classic', { background: '#abcdef' });
    expect(kept.value('compositeBackground')).toBe('#ffffff');
    const strip = await themed('forest', { mainBkg: '#123456' });
    expect(strip.value('compositeTitleBackground')).toBe('#123456');
    // `default` keeps v12's `#ececff` strip under a `mainBkg` override (`canvasNodeBkg`, D656).
    const keptStrip = await themed('classic', { mainBkg: '#123456' });
    expect(keptStrip.value('compositeTitleBackground')).toBe('#ececff');
    const nested = await themed('base', { tertiaryColor: '#c0ffee' });
    expect(nested.value('altBackground')).toBe('#c0ffee');
  });

  // D638, #827: v12 drew state text and composite titles in `stateLabelColor`, which fell to
  // `primaryTextColor` in every classic theme (`stateBkg` was still unset when it ran). The
  // redux and neo families keep `nodeTextColor` and `titleColor`.
  it.each([
    ['classic', '#131300', '#131300'],
    ['classic-dark', '#e0dfdf', '#e0dfdf'],
    ['default', '#1f2240', '#1f2240'],
    ['dark', '#e8e9f7', '#e8e9f7'],
    ['forest', '#321b67', '#321b67'],
    ['neutral', '#111111', '#111111'],
    ['base', '#333333', '#333333'],
    ['redux', '#28253d', '#28253d'],
    ['redux-color', '#28253d', '#28253d'],
    ['redux-dark', '#e0dfdf', '#dfe0e0'],
    ['redux-dark-color', '#e0dfdf', '#dfe0e0'],
    ['neo', '#333333', '#000000'],
    ['neo-dark', '#e0dfdf', '#dfe0e0'],
  ] as const)(
    '%s: stateLabelColor %s, compositeTitleColor %s (D638)',
    async (name, text, title) => {
      const t = await themed(name);
      expect(t.value('stateLabelColor')).toBe(text);
      expect(t.value('compositeTitleColor')).toBe(title);
    }
  );

  it('follows primaryTextColor in the classic family, and stateLabelColor recolours titles (D638)', async () => {
    const t = await themed('neutral', { primaryTextColor: '#123456' });
    expect(t.value('stateLabelColor')).toBe('#123456');
    expect(t.value('compositeTitleColor')).toBe('#123456');
    const own = await themed('classic', { stateLabelColor: '#654321' });
    expect(own.value('compositeTitleColor')).toBe('#654321');
    // The other families read nodeTextColor and titleColor, whatever those follow.
    const redux = await themed('redux', { nodeTextColor: '#123456', titleColor: '#abcdef' });
    expect(redux.value('stateLabelColor')).toBe('#123456');
    expect(redux.value('compositeTitleColor')).toBe('#abcdef');
  });

  // D909: the new themes draw every composite in the box colours, with no palette slot, and
  // round the choice diamond's tips by 2 px; every other theme keeps v12's.
  it.each(THEME_NAMES)('%s: the composite palette and the choice radius (D909)', async (name) => {
    const t = await themed(name);
    const indigo = name === 'default' || name === 'dark';
    expect(t.value('stateCompositePalette')).toBe(indigo ? 'false' : 'true');
    expect(t.number('stateChoiceRadius')).toBe(indigo ? 2 : 0);
  });

  it('lets an author turn the composite palette back on, and set the choice radius (D909)', async () => {
    const t = await themed('default', { stateCompositePalette: true, stateChoiceRadius: 5 });
    expect(t.value('stateCompositePalette')).toBe('true');
    expect(t.number('stateChoiceRadius')).toBe(5);
    const strip = await themed('default', { compositeTitleBackground: '#ff0000' });
    expect(strip.value('compositeTitleBackground')).toBe('#ff0000');
  });

  it('takes themeVariables overrides', async () => {
    const t = await themed('redux-color', {
      compositeTitleBackground: '#ff0000',
      altBackground: '#00ff00',
    });
    expect(t.value('compositeTitleBackground')).toBe('#ff0000');
    expect(t.value('altBackground')).toBe('#00ff00');
  });

  it('fills the transition tag with edgeLabelBackground and inks it with textColor (#1346, D713, D715)', async () => {
    // [ink, fill] with no override: the textColor and background the tag drew before.
    const TAG: Record<string, [string, string]> = {
      classic: ['#333333', '#ffffff'],
      'classic-dark': ['#cccccc', '#333333'],
      default: ['#1f2240', '#ffffff'],
      dark: ['#e8e9f7', '#13141f'],
      forest: ['#000000', '#ffffff'],
      neutral: ['#000000', '#ffffff'],
      base: ['#333333', '#f4f4f4'],
      redux: ['#28253d', '#ffffff'],
      'redux-color': ['#28253d', '#ffffff'],
      'redux-dark': ['#cccccc', '#333333'],
      'redux-dark-color': ['#cccccc', '#333333'],
      neo: ['#333333', '#ffffff'],
      'neo-dark': ['#cccccc', '#333333'],
    };
    expect(THEME_NAMES).toHaveLength(13);
    for (const name of THEME_NAMES) {
      const t = await themed(name);
      expect([t.value('stateEdgeLabelColor'), t.value('stateEdgeLabelBackground')], name).toEqual(
        TAG[name]
      );
      expect(TAG[name], name).toEqual([t.value('textColor'), t.value('edgeLabelBackground')]);
    }
  });

  it('follows edgeLabelBackground, and stateEdgeLabelBackground for state alone (D715)', async () => {
    const shared = await themed('classic', { edgeLabelBackground: '#ffe0a0' });
    expect(shared.value('stateEdgeLabelBackground')).toBe('#ffe0a0');
    const own = await themed('classic', { stateEdgeLabelBackground: '#a0e0ff' });
    expect([own.value('stateEdgeLabelBackground'), own.value('edgeLabelBackground')]).toEqual([
      '#a0e0ff',
      '#ffffff',
    ]);
  });

  it('keeps the tag ink readable on a light tag under a dark theme (D713)', async () => {
    for (const vars of [{ background: '#fafafa' }, { edgeLabelBackground: '#fafafa' }]) {
      const t = await themed('classic-dark', vars);
      const ink = parseColor(t.value('stateEdgeLabelColor'))!;
      const fill = parseColor(t.value('stateEdgeLabelBackground'))!;
      expect(contrastRatio(ink, fill), JSON.stringify(vars)).toBeGreaterThanOrEqual(4.5);
    }
    // An author's own ink wins as written.
    const own = await themed('classic-dark', { stateEdgeLabelColor: '#123456' });
    expect(own.value('stateEdgeLabelColor')).toBe('#123456');
  });

  // D825, #1315: v12's `stateBkg`, `transitionColor` and `transitionLabelColor` resolve to the
  // existing defaults in every built-in theme when unset, and override each paint independently.
  it('resolves stateBkg, transitionColor and transitionLabelColor to built-in defaults (D825, #1315)', async () => {
    const DEFAULTS: Record<string, [string, string, string]> = {
      classic: ['#ececff', '#333333', '#333333'],
      'classic-dark': ['#1f2020', '#d3d3d3', '#cccccc'],
      default: ['#f0f1fe', '#1f2240', '#1f2240'],
      dark: ['#23254a', '#e8e9f7', '#e8e9f7'],
      forest: ['#cde498', '#000000', '#000000'],
      neutral: ['#eeeeee', '#666666', '#000000'],
      base: ['#fff4dd', '#0b0b0b', '#333333'],
      redux: ['#ffffff', '#000000', '#28253d'],
      'redux-color': ['#ffffff', '#000000', '#28253d'],
      'redux-dark': ['#111113', '#cccccc', '#cccccc'],
      'redux-dark-color': ['#111113', '#cccccc', '#cccccc'],
      neo: ['#ffffff', '#000000', '#333333'],
      'neo-dark': ['#2a2020', '#cccccc', '#cccccc'],
    };
    expect(THEME_NAMES).toHaveLength(13);
    for (const name of THEME_NAMES) {
      const t = await themed(name);
      expect(
        [t.value('stateBkg'), t.value('transitionColor'), t.value('transitionLabelColor')],
        name
      ).toEqual(DEFAULTS[name]);
    }
  });

  it('honours stateBkg, transitionColor and transitionLabelColor overrides without leaking to shared variables (D825, #1315)', async () => {
    const t = await themed('classic', {
      stateBkg: '#eeeeff',
      transitionColor: '#0000cc',
      transitionLabelColor: '#008800',
    });
    expect(t.value('stateBkg')).toBe('#eeeeff');
    expect(t.value('mainBkg')).toBe('#ececff');
    expect(t.value('transitionColor')).toBe('#0000cc');
    expect(t.value('lineColor')).toBe('#333333');
    expect(t.value('transitionLabelColor')).toBe('#008800');
    expect(t.value('stateEdgeLabelColor')).toBe('#333333');

    // Unset v12 names continue to follow their underlying variables.
    const fromMain = await themed('classic', { mainBkg: '#d9ead3' });
    expect(fromMain.value('stateBkg')).toBe('#d9ead3');
    const fromTagInk = await themed('classic-dark', { stateEdgeLabelColor: '#123456' });
    expect(fromTagInk.value('transitionLabelColor')).toBe('#123456');
  });

  // D824, #1311: `transitionColor` defaults to `lineColor` (replacing D668's `canvasLineColor`),
  // so setting `lineColor` recolours both transitions and arrowheads in every theme while
  // `transitionColor` and `arrowheadColor` still override each on its own (D680, D825).
  it.each(['default', 'dark', 'classic', 'classic-dark', 'forest', 'neutral', 'base'] as const)(
    '%s: lineColor override reaches both transitionColor and arrowheadColor (D824, #1311)',
    async (name) => {
      const t = await themed(name, { lineColor: '#ffd966' });
      expect(t.value('transitionColor')).toBe('#ffd966');
      expect(t.value('arrowheadColor')).toBe('#ffd966');
    }
  );

  it('keeps arrowheadColor and transitionColor independent overrides under D824 (D680, D825)', async () => {
    const headOnly = await themed('classic', { arrowheadColor: '#cc0000' });
    expect(headOnly.value('arrowheadColor')).toBe('#cc0000');
    expect(headOnly.value('transitionColor')).toBe('#333333');

    const lineOnly = await themed('classic', { transitionColor: '#0000cc' });
    expect(lineOnly.value('transitionColor')).toBe('#0000cc');
    expect(lineOnly.value('arrowheadColor')).toBe('#333333');
  });

  it('keeps transitionLabelColor readable under D713 contrast rules unless overridden directly (D825, #1315)', async () => {
    for (const vars of [
      { background: '#fafafa' },
      { edgeLabelBackground: '#fafafa' },
      { stateEdgeLabelBackground: '#fafafa' },
    ]) {
      const t = await themed('classic-dark', vars);
      expect(t.value('transitionLabelColor')).toBe(t.value('stateEdgeLabelColor'));
      const ink = parseColor(t.value('transitionLabelColor'))!;
      const fill = parseColor(t.value('stateEdgeLabelBackground'))!;
      expect(contrastRatio(ink, fill), JSON.stringify(vars)).toBeGreaterThanOrEqual(4.5);
    }
    const own = await themed('classic-dark', {
      stateEdgeLabelBackground: '#fafafa',
      transitionLabelColor: '#008800',
    });
    expect(own.value('transitionLabelColor')).toBe('#008800');
  });
});
