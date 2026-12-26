/**
 * Kanban's column colours against their expected values, in the eleven themes v12 has too
 * (D374, D741). The values are the expected values (D658): what v12 12.2.0 computes, as printed
 * from v12, with v13's value where a decision made v13 differ: D374 (`neo-dark`, `redux-dark`
 * and `redux-dark-color` darken their columns under the dark trait, where v12 lightens them)
 * and D741 (`classic-dark` lightens under an author's `darkMode` too, where v12 darkens).
 * For #9441, default fills that darken to black in `neo-dark` and `redux-dark` use #1a1a1a.
 *
 * v12 colours a column with its diagram style sheet (`kanban/styles.ts`): `genSections` fills
 * `.section-<n-1>` with `adjuster(cScale<n>, 10)`, khroma's `lighten`, or its `darken` when the
 * options say `darkMode`. `V12_COLUMNS` holds each slot's fill as that very function,
 * `diagram.styles` of 12.2.0's kanban chunk, wrote it with the options v12's `mermaidAPI` gives
 * it (D863). v13 resolves `kanbanColumn<n>` through the plugin's table (`theme/table.ts`).
 * Colours compare as hex.
 */
import { describe, expect, it } from 'vitest';
import { PALETTE_LIMIT, createTheme, loadTheme } from '@mermaid-js/core/theme';
import type { ThemeName } from '@mermaid-js/core/theme';
import { kanban } from '@mermaid-js/diagram-kanban';
import { hex } from '../hex.ts';
import { v12Calls, type V12Calls, V12_THEME_NAMES } from '../v12-calls.ts';

/**
 * The expected column fill of each `cScale` slot (D658), by call: v12 12.2.0's, read from its
 * kanban `styles()` (`.section-<n-1> rect`) and printed from v12 (#1613, D863), with v13's value
 * where D374, D741 or #9441 made v13 differ.
 */
const V12_COLUMNS: V12Calls<string[]> = {
  'redux-color': [
    '#fadbff',
    '#74f1e0',
    '#ffd09d',
    '#f3e5ff',
    '#a9f6c6',
    '#ece7ff',
    '#ffd5d5',
    '#ffe653',
    '#d6ddff',
    '#cef781',
    '#a7e4ff',
    '#ffd4d9',
  ],
  redux: [
    '#d9d9d9',
    '#d9d9d9',
    '#d9d9d9',
    '#d9d9d9',
    '#d9d9d9',
    '#d9d9d9',
    '#d9d9d9',
    '#d9d9d9',
    '#d9d9d9',
    '#d9d9d9',
    '#d9d9d9',
    '#d9d9d9',
  ],
  'redux-dark': [
    '#1a1a1a',
    '#1a1a1a',
    '#1a1a1a',
    '#1a1a1a',
    '#1a1a1a',
    '#1a1a1a',
    '#1a1a1a',
    '#1a1a1a',
    '#a7a6a4',
    '#1a1a1a',
    '#1a1a1a',
    '#1a1a1a',
  ],
  'redux-dark-color': [
    '#ee75ff',
    '#18e7cb',
    '#ffa037',
    '#c17fff',
    '#4dec8a',
    '#9c81ff',
    '#ff6f6f',
    '#ecca00',
    '#7089ff',
    '#a8f121',
    '#41c4ff',
    '#ff6e81',
  ],
  default: [
    '#b9b9ff',
    '#ffffab',
    '#e8ffb9',
    '#dcb9ff',
    '#ffb9ff',
    '#ffb9dc',
    '#ffb9b9',
    '#ffdcb9',
    '#dcffb9',
    '#b9ffdc',
    '#b9ffff',
    '#b9dcff',
  ],
  dark: [
    '#383a3a',
    '#3e0000',
    '#771955',
    '#546e76',
    '#754628',
    '#9d0e0e',
    '#65007b',
    '#cc7801',
    '#23760a',
    '#2a2c41',
    '#003ca2',
    '#0182cf',
  ],
  forest: [
    '#cde498',
    '#cdffb2',
    '#e1efc0',
    '#a7e498',
    '#98e4af',
    '#98e4d5',
    '#98cde4',
    '#98a7e4',
    '#d598e4',
    '#e498a7',
    '#e4af98',
    '#e4d598',
  ],
  neutral: [
    '#6e6e6e',
    '#ffffff',
    '#6e6e6e',
    '#d4d4d4',
    '#919191',
    '#b3b3b3',
    '#f7f7f7',
    '#ffffff',
    '#f7f7f7',
    '#d4d4d4',
    '#b3b3b3',
    '#919191',
  ],
  base: [
    '#ffdb90',
    '#db90ff',
    '#aac5ff',
    '#ecff90',
    '#b4ff90',
    '#90ffa4',
    '#90ffdb',
    '#90ecff',
    '#c0b3ff',
    '#ff90ec',
    '#ff90b4',
    '#ffa490',
  ],
  neo: [
    '#a3a3fa',
    '#babad3',
    '#fbfbb6',
    '#cfa3fa',
    '#faa3fa',
    '#faa3cf',
    '#faa3a3',
    '#facfa3',
    '#d9fbb6',
    '#a3facf',
    '#a3fafa',
    '#a3cffa',
  ],
  'neo-dark': [
    '#1a1a1a',
    '#1a1a1a',
    '#1a1a1a',
    '#1a1a1a',
    '#1a1a1a',
    '#1a1a1a',
    '#1a1a1a',
    '#1a1a1a',
    '#a7a6a4',
    '#1a1a1a',
    '#1a1a1a',
    '#1a1a1a',
  ],
  '["default",{"darkMode":true}]': [
    '#5353ff',
    '#ffff45',
    '#c6ff53',
    '#a953ff',
    '#ff53ff',
    '#ff53a9',
    '#ff5353',
    '#ffa953',
    '#a9ff53',
    '#53ffa9',
    '#53ffff',
    '#53a9ff',
  ],
  '["dark",{"darkMode":true}]': [
    '#383a3a',
    '#3e0000',
    '#771955',
    '#546e76',
    '#754628',
    '#9d0e0e',
    '#65007b',
    '#cc7801',
    '#23760a',
    '#2a2c41',
    '#003ca2',
    '#0182cf',
  ],
};

const v12Columns = v12Calls('v12Columns', V12_COLUMNS);

const SLOTS = Array.from({ length: PALETTE_LIMIT }, (_, n) => n);

/** v13's `kanbanColumn<n>` of each slot under `theme`. */
async function v13Columns(theme: string, themeVariables?: Record<string, unknown>) {
  const t = createTheme(await loadTheme(theme as ThemeName), {
    diagram: kanban.theme,
    cssVariables: false,
    ...(themeVariables ? { themeVariables } : {}),
  });
  return SLOTS.map((n) => hex(t.value(`kanbanColumn${n}`)));
}

/** The title ink and the fill of each slot, as hex pairs. */
async function v13Titles(theme: string): Promise<[ink: string, fill: string][]> {
  const t = createTheme(await loadTheme(theme as ThemeName), {
    diagram: kanban.theme,
    cssVariables: false,
  });
  return SLOTS.map((n) => [
    hex(t.value(`kanbanColumnLabel${n}`))!,
    hex(t.value(`kanbanColumn${n}`))!,
  ]);
}

/** The WCAG 2 relative luminance of a hex colour. */
function luminance(c: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(c.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** The WCAG 2 contrast ratio of two hex colours. */
function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** The largest difference of one RGB channel between two hex colours. */
function channelGap(a: string | undefined, b: string | undefined): number {
  const rgb = (c = '') => [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16));
  const [x, y] = [rgb(a), rgb(b)];
  return Math.max(...x.map((v, i) => Math.abs(v - y[i]!)));
}

describe('kanban column colours against their expected values (D374, D741, D658)', () => {
  it('every column is the expected value, in all eleven themes', async () => {
    for (const name of V12_THEME_NAMES) {
      expect(await v13Columns(name), name).toEqual(v12Columns(name));
    }
  });

  it('darkens custom scale entries without imposing a minimum and keeps explicit fills', async () => {
    const author = { cScale2: '#262626', cScale3: '#004400', kanbanColumn4: '#020202' };
    for (const name of ['neo-dark', 'redux-dark', 'redux-dark-color', 'classic']) {
      const fills = await v13Columns(name, { darkMode: true, ...author });
      expect(fills.slice(2, 5), name).toEqual(['#0c0c0c', '#001100', '#020202']);
    }
  });

  it('keeps the original colours when a light theme uses darkMode', async () => {
    const darkMode = { darkMode: true };
    expect((await v13Columns('base', darkMode))[2]).toBe('#001644');
    expect((await v13Columns('neo', darkMode))[6]).toBe('#360303');
    expect((await v13Columns('forest', { ...darkMode, primaryColor: '#000077' }))[0]).toBe(
      '#000011'
    );
  });

  it('keeps dark hues derived from primaryColor and explicit palette lists', async () => {
    for (const name of ['neo-dark', 'redux-dark']) {
      const derived = await v13Columns(name, { primaryColor: '#0000cc' });
      expect(derived[0], name).toBe('#00001a');
      expect(derived[6], name).toBe('#1a0000');
      const custom = await v13Columns(name, { cScale: ['#262626', '#004400', '#000000'] });
      expect(custom.slice(0, 3), name).toEqual(['#0c0c0c', '#001100', '#000000']);
    }
  });

  it('respects an explicit base colour even when its derived fill is black', async () => {
    for (const name of ['neo-dark', 'redux-dark']) {
      const fills = await v13Columns(name, { primaryColor: '#1f2020' });
      expect(fills[0], name).toBe('#000000');
      expect(fills[1], name).toBe('#1a1a1a');
    }
  });

  it('lightens every column under theme: classic-dark, as v12 does (D741)', async () => {
    expect(await v13Columns('classic-dark')).toEqual(v12Columns('classic-dark'));
  });

  it('darkens under an author’s darkMode on a light theme, as v12 does', async () => {
    const author = { darkMode: true };
    const now = await v13Columns('classic', author);
    const old = v12Columns('default', author);
    expect(now).not.toEqual(await v13Columns('classic'));
    // khroma rounds some darkened channels one step up (#a953ff where v13 gives #a853ff).
    for (const n of SLOTS) expect(channelGap(now[n], old[n]), `slot ${n}`).toBeLessThanOrEqual(1);
  });

  it('lightens under theme: classic-dark with darkMode too (D741)', async () => {
    const author = { darkMode: true };
    expect(await v13Columns('classic-dark', author)).toEqual(await v13Columns('classic-dark'));
    expect(await v13Columns('classic-dark', author)).toEqual(v12Columns('dark', author));
  });
});

/**
 * Column titles against their fills (D893). v12 drew every title in
 * `textColor`; v13 keeps it where it reaches AA on the column's fill and takes black or white
 * where it does not. `INKS` lists every slot whose ink is not `textColor`, so a theme or rule
 * change that moves one shows here.
 */
const INKS: Readonly<Record<string, Readonly<Record<number, string>>>> = {
  'classic-dark': { 3: '#ffffff', 7: '#000000', 8: '#ffffff', 11: '#000000' },
  'neo-dark': { 8: '#000000' },
  neutral: { 0: '#ffffff', 2: '#ffffff' },
  'redux-dark': { 8: '#000000' },
  'redux-dark-color': Object.fromEntries(SLOTS.map((n) => [n, '#000000'])),
};

describe('kanban column titles against their fills (D893)', () => {
  it('reach WCAG AA, 4.5:1, in every slot of all eleven themes', async () => {
    const low: string[] = [];
    for (const name of V12_THEME_NAMES)
      for (const [n, [ink, fill]] of (await v13Titles(name)).entries())
        if (ratio(ink, fill) < 4.5) low.push(`${name} slot ${n}: ${ink} on ${fill}`);
    expect(low).toEqual([]);
  });

  it('are textColor, as in v12, except in the slots INKS lists', async () => {
    const found: Record<string, Record<number, string>> = {};
    for (const name of V12_THEME_NAMES) {
      const t = createTheme(await loadTheme(name), { cssVariables: false });
      const text = hex(t.value('textColor'));
      for (const [n, [ink]] of (await v13Titles(name)).entries())
        if (ink !== text) (found[name] ??= {})[n] = ink;
    }
    expect(found).toEqual(INKS);
  });
});

/**
 * v13's own `default` and `dark` (D909), which v12 has no oracle for: a column is "tint and
 * outline", the slot's pale fill behind its `borderColorArray` outline, 1.5 px wide.
 */
describe('kanban columns in the indigo family (D909)', () => {
  const OUTLINES = [
    '#e879f9',
    '#2dd4bf',
    '#fb923c',
    '#22d3ee',
    '#4ade80',
    '#a78bfa',
    '#f87171',
    '#facc15',
    '#818cf8',
    '#a3e635',
    '#38bdf8',
    '#fb7185',
  ];
  const table = async (theme: ThemeName, themeVariables?: Record<string, unknown>) =>
    createTheme(await loadTheme(theme), {
      diagram: kanban.theme,
      cssVariables: false,
      ...(themeVariables ? { themeVariables } : {}),
    });
  const strokes = async (theme: ThemeName) => {
    const t = await table(theme);
    return SLOTS.map((n) => hex(t.value(`kanbanColumnStroke${n}`)));
  };

  it('default: the theme’s pale fills, outlined in the slot colour at 1.5 px', async () => {
    const t = await table('default');
    expect(await v13Columns('default')).toEqual(t.palette('bkgColorArray').map((c) => hex(c)));
    expect(await strokes('default')).toEqual(OUTLINES);
    expect(t.value('kanbanColumnOutlined')).toBe('true');
    expect(t.number('kanbanColumnStrokeWidth')).toBe(1.5);
  });

  it('dark: the slot colour mixed 16% into the page, under the same outlines', async () => {
    const t = await table('dark');
    expect(t.palette('bkgColorArray')).toEqual([]);
    expect((await v13Columns('dark')).slice(0, 3)).toEqual(['#352442', '#173339', '#382824']);
    expect(await strokes('dark')).toEqual(OUTLINES);
    expect(t.number('kanbanColumnStrokeWidth')).toBe(1.5);
  });

  it('titles read on the tints: the theme’s ink, at AA, in every slot of both themes', async () => {
    for (const name of ['default', 'dark'] as const) {
      const text = hex((await table(name)).value('textColor'));
      for (const [n, [ink, fill]] of (await v13Titles(name)).entries()) {
        expect(ink, `${name} slot ${n}`).toBe(text);
        expect(ratio(ink, fill), `${name} slot ${n}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('an author’s cScale<n> or kanbanColumn<n> still paints the column, stroke included', async () => {
    const scale = await table('default', { cScale2: '#ff0000' });
    expect(scale.value('kanbanColumn2')).toBe('#ff0000');
    expect(scale.value('kanbanColumnStroke2')).toBe('#ff0000');
    const column = await table('dark', { kanbanColumn2: '#00ff00' });
    expect(column.value('kanbanColumn2')).toBe('#00ff00');
    expect(column.value('kanbanColumnStroke2')).toBe('#00ff00');
  });

  it('every other theme strokes a column in its fill, 1 px wide', async () => {
    for (const name of V12_THEME_NAMES) {
      const t = await table(name);
      expect(t.value('kanbanColumnOutlined'), name).toBe('false');
      expect(t.number('kanbanColumnStrokeWidth'), name).toBe(1);
    }
  });
});
