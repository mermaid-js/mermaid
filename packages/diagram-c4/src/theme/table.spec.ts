/**
 * Legacy C4's element variables (D909): v12's config colours in every theme but the `indigo`
 * family's `default` and `dark`, which draw the theme's box, neutral externals and the page's ink.
 *
 * C4's relation-label tag variables (#1351, D713, D714, D715): `c4EdgeLabelBackground` and
 * `c4EdgeLabelColor` resolve through `createTheme` in the built-in themes, and
 * `c4RelationColor` takes its default from `textColor`.
 */
import type { DiagramPlugin } from '@mermaid-js/core';
import {
  THEME_NAMES,
  contrastRatio,
  createTheme,
  loadTheme,
  parseColor,
} from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { c4 } from '../plugin.ts';

const { theme: table }: Pick<DiagramPlugin, 'id' | 'theme'> = c4;

const themed = async (name: string, themeVariables?: Record<string, unknown>) =>
  createTheme(await loadTheme(name as 'default'), {
    diagram: table,
    themeVariables,
    cssVariables: false,
  });

describe('the C4 relation-label tag variables', () => {
  it('fills the C4 tag with edgeLabelBackground and inks it with textColor (#1351, D713, D715)', async () => {
    // [ink, fill, c4RelationColor] with no override.
    const TAG: Record<string, [string, string, string]> = {
      default: ['#1f2240', '#ffffff', '#1f2240'],
      dark: ['#e8e9f7', '#13141f', '#e8e9f7'],
      classic: ['#333333', '#ffffff', '#333333'],
      'classic-dark': ['#cccccc', '#333333', '#cccccc'],
      forest: ['#000000', '#ffffff', '#000000'],
      neutral: ['#000000', '#ffffff', '#000000'],
      base: ['#333333', '#f4f4f4', '#333333'],
      redux: ['#28253d', '#ffffff', '#28253d'],
      'redux-color': ['#28253d', '#ffffff', '#28253d'],
      'redux-dark': ['#cccccc', '#333333', '#cccccc'],
      'redux-dark-color': ['#cccccc', '#333333', '#cccccc'],
      neo: ['#333333', '#ffffff', '#333333'],
      'neo-dark': ['#cccccc', '#333333', '#cccccc'],
    };
    expect(THEME_NAMES).toHaveLength(13);
    for (const name of THEME_NAMES) {
      const t = await themed(name);
      expect(
        [t.value('c4EdgeLabelColor'), t.value('c4EdgeLabelBackground'), t.value('c4RelationColor')],
        name
      ).toEqual(TAG[name]);
      expect(TAG[name], name).toEqual([
        t.value('textColor'),
        t.value('edgeLabelBackground'),
        t.value('textColor'),
      ]);
    }
  });

  it('follows textColor for the relation colour, also under darkMode (D714)', async () => {
    const own = await themed('classic', { textColor: '#102030' });
    expect(own.value('c4RelationColor')).toBe('#102030');
    const dark = await themed('base', { darkMode: true, textColor: '#e0e0e0' });
    expect(dark.value('c4RelationColor')).toBe('#e0e0e0');
  });

  it('follows edgeLabelBackground, and c4EdgeLabelBackground for C4 alone (D715)', async () => {
    const shared = await themed('classic', { edgeLabelBackground: '#ffe0a0' });
    expect(shared.value('c4EdgeLabelBackground')).toBe('#ffe0a0');
    const own = await themed('classic', { c4EdgeLabelBackground: '#a0e0ff' });
    expect([own.value('c4EdgeLabelBackground'), own.value('edgeLabelBackground')]).toEqual([
      '#a0e0ff',
      '#ffffff',
    ]);
  });

  it('keeps the tag ink readable on a light tag under a dark theme (D713)', async () => {
    for (const vars of [{ background: '#fafafa' }, { edgeLabelBackground: '#fafafa' }]) {
      const t = await themed('classic-dark', vars);
      const ink = parseColor(t.value('c4EdgeLabelColor'))!;
      const fill = parseColor(t.value('c4EdgeLabelBackground'))!;
      expect(contrastRatio(ink, fill), JSON.stringify(vars)).toBeGreaterThanOrEqual(4.5);
    }
    // An author's own ink wins as written.
    const own = await themed('classic-dark', { c4EdgeLabelColor: '#123456' });
    expect(own.value('c4EdgeLabelColor')).toBe('#123456');
  });
});

describe('the legacy C4 element variables (D909)', () => {
  const GROUPS = ['Person', 'System', 'Container', 'Component'] as const;
  /** `[bg, border]` of each own group, then of each external one. */
  const palette = (t: Awaited<ReturnType<typeof themed>>): string[][] =>
    ['', 'External'].flatMap((prefix) =>
      GROUPS.map((g) => [t.value(`c4${prefix}${g}BgColor`), t.value(`c4${prefix}${g}BorderColor`)])
    );
  /** v12's `C4DiagramConfig` defaults, as written. */
  const V12 = [
    ['#08427B', '#073B6F'],
    ['#1168BD', '#3C7FC0'],
    ['#438DD5', '#3C7FC0'],
    ['#85BBF0', '#78A8D8'],
    ['#686868', '#8A8A8A'],
    ['#999999', '#8A8A8A'],
    ['#B3B3B3', '#A6A6A6'],
    ['#CCCCCC', '#BFBFBF'],
  ];

  it('are v12’s config colours, white text and v12’s boundaries in every theme but `default` and `dark`', async () => {
    for (const name of THEME_NAMES.filter((n) => n !== 'default' && n !== 'dark')) {
      const t = await themed(name);
      expect(palette(t), name).toEqual(V12);
      expect([t.value('c4ElementTextColor'), t.value('c4ElementAltTextColor')], name).toEqual([
        '#FFFFFF',
        '#FFFFFF',
      ]);
      expect(t.value('c4BoundaryColor'), name).toBe(
        name.includes('dark') ? t.value('nodeBorder') : '#444444'
      );
    }
  });

  it('are the box, neutral externals, the ink and a muted boundary in `default` and `dark`', async () => {
    const light = await themed('default');
    // Four nuances of one fill, the person the darkest (as v12's four blues), in one border.
    const nuanced = (fills: string[], border: string) => fills.map((fill) => [fill, border]);
    expect(palette(light)).toEqual([
      ...nuanced(['#d0d2f6', '#e0e1fa', '#f0f1fe', '#f8f8ff'], '#6a6fdc'),
      ...nuanced(['#dcdce1', '#e8e9ec', '#f5f5f7', '#fafafb'], '#8b8d9c'),
    ]);
    expect([
      light.value('c4ElementTextColor'),
      light.value('c4ElementAltTextColor'),
      light.value('c4BoundaryColor'),
    ]).toEqual(['#1f2240', '#ffffff', '#5b5e78']);
    const dark = await themed('dark');
    expect(palette(dark)).toEqual([
      ...nuanced(['#3c3e73', '#2f325f', '#23254a', '#1b1d35'], '#8a8ff5'),
      ...nuanced(['#343544', '#292a37', '#1d1e2b', '#181925'], '#7d7f92'),
    ]);
    expect([
      dark.value('c4ElementTextColor'),
      dark.value('c4ElementAltTextColor'),
      dark.value('c4BoundaryColor'),
    ]).toEqual(['#e8e9f7', '#13141f', '#b9bbd0']);
  });

  it('follow the author’s shared variables in `default`, and an author’s own value in any theme', async () => {
    const shared = await themed('default', {
      mainBkg: '#eeffee',
      nodeBorder: '#006600',
      textColor: '#002200',
    });
    expect(palette(shared).slice(0, 4)).toEqual(
      ['#b5dab5', '#d1edd1', '#eeffee', '#f7fff7'].map((fill) => [fill, '#006600'])
    );
    expect(shared.value('c4ElementTextColor')).toBe('#002200');
    for (const name of ['default', 'dark', 'classic', 'redux-color']) {
      const t = await themed(name, { c4SystemBgColor: '#123456', c4BoundaryColor: '#654321' });
      expect([t.value('c4SystemBgColor'), t.value('c4BoundaryColor')], name).toEqual([
        '#123456',
        '#654321',
      ]);
    }
  });
});
