/**
 * #385: the gantt theme variables against v12 12.2.0's resolved `getThemeVariables()` (D151:
 * v12 is the oracle). Every value comes from the shared derivation (`LIGHT_RULES`,
 * `DARK_RULES`) over shared variables; no theme spec names a gantt variable (D331). The classic
 * family's entries repair the contrast of the active outline, the `vert` marker and text on a
 * critical bar from the same shared variables (#801, spec #795 decision 2). Where v12
 * gave a theme its own gantt colour that no shared variable carries, v13 differs: those are
 * listed here as `[v12, v13]` and under "For the maintainer" in the spec #293 notes (GAPS
 * #385), so a change in either direction fails until the list is updated.
 */
import { readdirSync, readFileSync } from 'node:fs';
import {
  contrastRatio,
  createTheme,
  loadTheme,
  mixColors,
  parseColor,
  type Rgba,
  type ThemeName,
} from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { gantt } from '@mermaid-js/diagram-gantt';
import { REPO_ROOT } from '../index.ts';
import { hex } from '../hex.ts';
import { v12Table, type V12Table, V12_THEME_NAMES } from '../v12-calls.ts';

/**
 * v12 12.2.0's resolved theme variables (`getConfig().themeVariables`) that this spec reads, per
 * theme, each value with no override and the overrides that change it (D654’s form); printed once
 * from v12 (#1613, D863).
 */
const V12_VARS: V12Table = {
  overrides: [],
  themes: {
    'redux-color': {
      sectionBkgColor: '#f4a8ff',
      altSectionBkgColor: 'white',
      sectionBkgColor2: '#46ecd5',
      excludeBkgColor: '#eeeeee',
      gridColor: 'lightgrey',
      todayLineColor: 'red',
      vertLineColor: 'hsl(247.5, 0%, 9.2156862745%)',
      taskBkgColor: '#ECECFE',
      taskBorderColor: 'hsl(247.5, 0%, 9.2156862745%)',
      activeTaskBkgColor: 'hsl(240, 90%, 100%)',
      activeTaskBorderColor: '#ECECFE',
      doneTaskBkgColor: 'lightgrey',
      doneTaskBorderColor: 'grey',
      critBkgColor: 'red',
      critBorderColor: '#ff8888',
      taskTextColor: '#28253D',
      taskTextOutsideColor: '#28253D',
      taskTextDarkColor: '#28253D',
      taskTextClickableColor: '#003163',
    },
    redux: {
      sectionBkgColor: 'hsl(60, 90%, 100%)',
      altSectionBkgColor: 'white',
      sectionBkgColor2: '#ECECFE',
      excludeBkgColor: '#eeeeee',
      gridColor: 'lightgrey',
      todayLineColor: 'red',
      vertLineColor: 'hsl(247.5, 0%, 9.2156862745%)',
      taskBkgColor: '#ECECFE',
      taskBorderColor: 'hsl(247.5, 0%, 9.2156862745%)',
      activeTaskBkgColor: 'hsl(240, 90%, 100%)',
      activeTaskBorderColor: '#ECECFE',
      doneTaskBkgColor: 'lightgrey',
      doneTaskBorderColor: 'grey',
      critBkgColor: 'red',
      critBorderColor: '#ff8888',
      taskTextColor: '#28253D',
      taskTextOutsideColor: '#28253D',
      taskTextDarkColor: '#28253D',
      taskTextClickableColor: '#003163',
    },
    'redux-dark': {
      sectionBkgColor: 'hsl(20, 1.5873015873%, 12.3529411765%)',
      altSectionBkgColor: 'white',
      sectionBkgColor2: '#1f2020',
      excludeBkgColor: '#eeeeee',
      gridColor: 'lightgrey',
      todayLineColor: 'red',
      vertLineColor: '#cccccc',
      taskBkgColor: '#1f2020',
      taskBorderColor: '#cccccc',
      activeTaskBkgColor: 'hsl(180, 1.5873015873%, 35.3529411765%)',
      activeTaskBorderColor: '#1f2020',
      doneTaskBkgColor: 'hsl(240, 5.5555555556%, 23.0588235294%)',
      doneTaskBorderColor: 'grey',
      critBkgColor: 'red',
      critBorderColor: '#ff8888',
      taskTextColor: '#ccc',
      taskTextOutsideColor: '#ccc',
      taskTextDarkColor: '#ccc',
      taskTextClickableColor: '#003163',
    },
    'redux-dark-color': {
      sectionBkgColor: '#f4a8ff',
      altSectionBkgColor: '#333',
      sectionBkgColor2: '#46ecd5',
      excludeBkgColor: '#eeeeee',
      gridColor: 'lightgrey',
      todayLineColor: 'red',
      vertLineColor: '#cccccc',
      taskBkgColor: '#1f2020',
      taskBorderColor: '#cccccc',
      activeTaskBkgColor: 'hsl(180, 1.5873015873%, 35.3529411765%)',
      activeTaskBorderColor: '#1f2020',
      doneTaskBkgColor: 'hsl(240, 5.5555555556%, 23.0588235294%)',
      doneTaskBorderColor: 'grey',
      critBkgColor: 'red',
      critBorderColor: '#ff8888',
      taskTextColor: '#ccc',
      taskTextOutsideColor: '#ccc',
      taskTextDarkColor: '#ccc',
      taskTextClickableColor: '#003163',
    },
    default: {
      sectionBkgColor: 'rgba(102, 102, 255, 0.49)',
      altSectionBkgColor: 'white',
      sectionBkgColor2: '#fff400',
      excludeBkgColor: '#eeeeee',
      gridColor: 'lightgrey',
      todayLineColor: 'red',
      vertLineColor: 'navy',
      taskBkgColor: '#8a90dd',
      taskBorderColor: '#534fbc',
      activeTaskBkgColor: '#bfc7ff',
      activeTaskBorderColor: '#534fbc',
      doneTaskBkgColor: 'lightgrey',
      doneTaskBorderColor: 'grey',
      critBkgColor: 'red',
      critBorderColor: '#ff8888',
      taskTextColor: 'white',
      taskTextOutsideColor: 'black',
      taskTextDarkColor: 'black',
      taskTextClickableColor: '#003163',
    },
    dark: {
      sectionBkgColor: 'hsl(52.9411764706, 28.813559322%, 58.431372549%)',
      altSectionBkgColor: '#333',
      sectionBkgColor2: '#EAE8D9',
      excludeBkgColor: 'hsl(52.9411764706, 28.813559322%, 48.431372549%)',
      gridColor: 'lightgrey',
      todayLineColor: '#DB5757',
      vertLineColor: '#00BFFF',
      taskBkgColor: 'hsl(180, 1.5873015873%, 35.3529411765%)',
      taskBorderColor: '#ffffff',
      activeTaskBkgColor: '#81B1DB',
      activeTaskBorderColor: '#ffffff',
      doneTaskBkgColor: 'lightgrey',
      doneTaskBorderColor: 'grey',
      critBkgColor: '#E83737',
      critBorderColor: '#E83737',
      taskTextColor: 'hsl(28.5714285714, 17.3553719008%, 86.2745098039%)',
      taskTextOutsideColor: 'lightgrey',
      taskTextDarkColor: '#2c2c2c',
      taskTextClickableColor: '#003163',
    },
    forest: {
      sectionBkgColor: '#6eaa49',
      altSectionBkgColor: 'white',
      sectionBkgColor2: '#6eaa49',
      excludeBkgColor: '#eeeeee',
      gridColor: 'lightgrey',
      todayLineColor: 'red',
      vertLineColor: '#00BFFF',
      taskBkgColor: '#487e3a',
      taskBorderColor: '#13540c',
      activeTaskBkgColor: '#cde498',
      activeTaskBorderColor: '#13540c',
      doneTaskBkgColor: 'lightgrey',
      doneTaskBorderColor: 'grey',
      critBkgColor: 'red',
      critBorderColor: '#ff8888',
      taskTextColor: 'white',
      taskTextOutsideColor: 'black',
      taskTextDarkColor: 'black',
      taskTextClickableColor: '#003163',
    },
    neutral: {
      sectionBkgColor: 'hsl(0, 0%, 73.9215686275%)',
      altSectionBkgColor: 'white',
      sectionBkgColor2: 'hsl(0, 0%, 73.9215686275%)',
      excludeBkgColor: '#eeeeee',
      gridColor: 'hsl(0, 0%, 90%)',
      todayLineColor: '#d42',
      vertLineColor: '#d42',
      taskBkgColor: '#707070',
      taskBorderColor: 'hsl(0, 0%, 33.9215686275%)',
      activeTaskBkgColor: '#eee',
      activeTaskBorderColor: 'hsl(0, 0%, 33.9215686275%)',
      doneTaskBkgColor: '#bbb',
      doneTaskBorderColor: '#666',
      critBkgColor: '#d42',
      critBorderColor: 'hsl(10.9090909091, 73.3333333333%, 40%)',
      taskTextColor: 'white',
      taskTextOutsideColor: '#333',
      taskTextDarkColor: '#333',
      taskTextClickableColor: '#003163',
    },
    base: {
      sectionBkgColor: 'hsl(220.5882352941, 100%, 98.3333333333%)',
      altSectionBkgColor: 'white',
      sectionBkgColor2: '#fff4dd',
      excludeBkgColor: '#eeeeee',
      gridColor: 'lightgrey',
      todayLineColor: 'red',
      vertLineColor: 'navy',
      taskBkgColor: '#fff4dd',
      taskBorderColor: 'hsl(40.5882352941, 60%, 83.3333333333%)',
      activeTaskBkgColor: 'hsl(40.5882352941, 100%, 100%)',
      activeTaskBorderColor: '#fff4dd',
      doneTaskBkgColor: 'lightgrey',
      doneTaskBorderColor: 'grey',
      critBkgColor: 'red',
      critBorderColor: '#ff8888',
      taskTextColor: '#333',
      taskTextOutsideColor: '#333',
      taskTextDarkColor: '#333',
      taskTextClickableColor: '#003163',
    },
    neo: {
      sectionBkgColor: 'hsl(60, 90%, 100%)',
      altSectionBkgColor: 'white',
      sectionBkgColor2: '#ECECFE',
      excludeBkgColor: '#eeeeee',
      gridColor: 'lightgrey',
      todayLineColor: 'red',
      vertLineColor: 'hsl(0, 0%, 70%)',
      taskBkgColor: '#ECECFE',
      taskBorderColor: 'hsl(0, 0%, 70%)',
      activeTaskBkgColor: 'hsl(240, 90%, 100%)',
      activeTaskBorderColor: '#ECECFE',
      doneTaskBkgColor: 'lightgrey',
      doneTaskBorderColor: 'grey',
      critBkgColor: 'red',
      critBorderColor: '#ff8888',
      taskTextColor: '#333',
      taskTextOutsideColor: '#333',
      taskTextDarkColor: '#333',
      taskTextClickableColor: '#003163',
    },
    'neo-dark': {
      sectionBkgColor: 'hsl(20, 1.5873015873%, 12.3529411765%)',
      altSectionBkgColor: 'white',
      sectionBkgColor2: '#1f2020',
      excludeBkgColor: '#eeeeee',
      gridColor: 'lightgrey',
      todayLineColor: 'red',
      vertLineColor: '#cccccc',
      taskBkgColor: '#1f2020',
      taskBorderColor: '#cccccc',
      activeTaskBkgColor: 'hsl(180, 1.5873015873%, 35.3529411765%)',
      activeTaskBorderColor: '#1f2020',
      doneTaskBkgColor: 'hsl(0, 13.5135135135%, 30.5098039216%)',
      doneTaskBorderColor: 'grey',
      critBkgColor: 'red',
      critBorderColor: '#ff8888',
      taskTextColor: '#ccc',
      taskTextOutsideColor: '#ccc',
      taskTextDarkColor: '#ccc',
      taskTextClickableColor: '#003163',
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

const GANTT = [
  'sectionBkgColor',
  'altSectionBkgColor',
  'sectionBkgColor2',
  'excludeBkgColor',
  'gridColor',
  'todayLineColor',
  'vertLineColor',
  'taskBkgColor',
  'taskBorderColor',
  'activeTaskBkgColor',
  'activeTaskBorderColor',
  'doneTaskBkgColor',
  'doneTaskBorderColor',
  'critBkgColor',
  'critBorderColor',
  'taskTextColor',
  'taskTextOutsideColor',
  'taskTextDarkColor',
] as const;

/** Per theme, the variables whose v13 value is not v12's: `[v12, v13]`. */
const DIFFERS: Readonly<Record<string, Readonly<Record<string, readonly [string, string]>>>> = {
  'redux-color': {
    sectionBkgColor2: ['#46ecd5', '#f4a8ff'],
    vertLineColor: ['#171717', '#28253d'],
    taskBkgColor: ['#ececfe', '#cccccc'],
    taskBorderColor: ['#171717', '#28253d'],
    activeTaskBorderColor: ['#ececfe', '#cccccc'],
  },
  redux: {
    sectionBkgColor: ['#ffffff', '#bfbfbf'],
    sectionBkgColor2: ['#ececfe', '#bfbfbf'],
    vertLineColor: ['#171717', '#28253d'],
    taskBkgColor: ['#ececfe', '#cccccc'],
    taskBorderColor: ['#171717', '#28253d'],
    activeTaskBorderColor: ['#ececfe', '#cccccc'],
  },
  'redux-dark': {
    sectionBkgColor: ['#201f1f', '#000000'],
    sectionBkgColor2: ['#1f2020', '#000000'],
  },
  'redux-dark-color': {
    altSectionBkgColor: ['#333333', '#ffffff'],
    sectionBkgColor2: ['#46ecd5', '#f4a8ff'],
  },
  classic: {
    sectionBkgColor: ['#6666ff7d', '#9898d1'],
    sectionBkgColor2: ['#fff400', '#9898d1'],
    vertLineColor: ['#000080', '#333333'],
    taskBkgColor: ['#8a90dd', '#ececff'],
    taskBorderColor: ['#534fbc', '#c7c7f1'],
    activeTaskBkgColor: ['#bfc7ff', '#ffffff'],
    activeTaskBorderColor: ['#534fbc', '#333333'],
    taskTextColor: ['#ffffff', '#333333'],
    taskTextOutsideColor: ['#000000', '#333333'],
    taskTextDarkColor: ['#000000', '#333333'],
  },
  'classic-dark': {
    sectionBkgColor: ['#b4ac76', '#000000'],
    altSectionBkgColor: ['#333333', '#ffffff'],
    sectionBkgColor2: ['#eae8d9', '#000000'],
    excludeBkgColor: ['#9f9758', '#eeeeee'],
    todayLineColor: ['#db5757', '#ff0000'],
    vertLineColor: ['#00bfff', '#d3d3d3'],
    taskBkgColor: ['#595c5c', '#1f2020'],
    taskBorderColor: ['#ffffff', '#cccccc'],
    activeTaskBkgColor: ['#81b1db', '#595c5c'],
    activeTaskBorderColor: ['#ffffff', '#d3d3d3'],
    doneTaskBkgColor: ['#d3d3d3', '#474949'],
    critBkgColor: ['#e83737', '#990000'],
    critBorderColor: ['#e83737', '#ff8888'],
    taskTextColor: ['#e2dcd6', '#cccccc'],
    taskTextOutsideColor: ['#d3d3d3', '#cccccc'],
    taskTextDarkColor: ['#2c2c2c', '#ffffff'],
  },
  forest: {
    sectionBkgColor: ['#6eaa49', '#98b25c'],
    sectionBkgColor2: ['#6eaa49', '#98b25c'],
    vertLineColor: ['#00bfff', '#000000'],
    taskBkgColor: ['#487e3a', '#cde498'],
    taskBorderColor: ['#13540c', '#abb594'],
    activeTaskBkgColor: ['#cde498', '#fafcf5'],
    activeTaskBorderColor: ['#13540c', '#000000'],
    taskTextColor: ['#ffffff', '#000000'],
  },
  neutral: {
    sectionBkgColor: ['#bdbdbd', '#aeaeae'],
    sectionBkgColor2: ['#bdbdbd', '#aeaeae'],
    gridColor: ['#e6e6e6', '#d3d3d3'],
    todayLineColor: ['#dd4422', '#ff0000'],
    vertLineColor: ['#dd4422', '#666666'],
    taskBkgColor: ['#707070', '#eeeeee'],
    taskBorderColor: ['#575757', '#d4d4d4'],
    activeTaskBkgColor: ['#eeeeee', '#ffffff'],
    activeTaskBorderColor: ['#575757', '#666666'],
    doneTaskBkgColor: ['#bbbbbb', '#d3d3d3'],
    doneTaskBorderColor: ['#666666', '#808080'],
    critBkgColor: ['#dd4422', '#ff0000'],
    critBorderColor: ['#b1361b', '#ff8888'],
    taskTextColor: ['#ffffff', '#000000'],
    taskTextOutsideColor: ['#333333', '#000000'],
    taskTextDarkColor: ['#333333', '#000000'],
  },
  base: {
    sectionBkgColor: ['#f6f9ff', '#d1bb8b'],
    sectionBkgColor2: ['#fff4dd', '#d1bb8b'],
    vertLineColor: ['#000080', '#0b0b0b'],
    taskBorderColor: ['#eeddbb', '#d9cfbc'],
    activeTaskBorderColor: ['#fff4dd', '#0b0b0b'],
  },
  neo: {
    sectionBkgColor: ['#ffffff', '#8b8bf9'],
    sectionBkgColor2: ['#ececfe', '#8b8bf9'],
    taskBkgColor: ['#ececfe', '#cccccc'],
    activeTaskBorderColor: ['#ececfe', '#cccccc'],
  },
  'neo-dark': {
    sectionBkgColor: ['#201f1f', '#000000'],
    sectionBkgColor2: ['#1f2020', '#000000'],
  },
};

describe('gantt theme variables against v12 12.2.0 (#385, D151, D331)', () => {
  it.each(V12_THEME_NAMES.map((n) => [n]))('%s: v12’s values but the listed ones', async (name) => {
    const old = v12Vars(name);
    const theme = createTheme(await loadTheme(name), { diagram: gantt.theme, cssVariables: false });
    const differs: Record<string, [string, string]> = {};
    for (const v of GANTT) {
      const pair: [string, string] = [hex(old[v], String), hex(theme.value(v), String)];
      if (pair[0] !== pair[1]) differs[v] = pair;
    }
    expect(differs).toEqual(DIFFERS[name]);
  });

  /** The CSS a classic theme writes for one gantt variable. */
  const css = async (name: ThemeName, variable: string): Promise<string | undefined> => {
    const theme = createTheme(await loadTheme(name), { diagram: gantt.theme });
    theme.color(variable);
    return theme.rootStyle()[`--_${gantt.theme.vars[variable]!.alias}`];
  };
  const CLASSIC = ['classic', 'classic-dark', 'forest', 'neutral', 'base'] as const;

  it("keeps bar text on the theme's text, so a host's --mermaid-textColor reaches it (D574)", async () => {
    for (const name of CLASSIC)
      expect(await css(name, 'taskTextColor'), name).toBe(
        'var(--mermaid-taskTextColor,var(--_tx))'
      );
  });

  // The line colour as the named themes pin it where v12 keeps its own (`guideLineColor`, D656).
  it('outlines the active bar in the line colour in the classic themes (D574, D656)', async () => {
    for (const name of CLASSIC)
      expect(await css(name, 'activeTaskBorderColor'), name).toBe(
        'var(--mermaid-activeTaskBorderColor,var(--_gdl))'
      );
  });

  // #1249, D726, D730, and mermaid-js/mermaid-v13#1664, D889 for the redux and neo families: the
  // tinted bands (the first and, as zebra rows, the third) are visibly bands in every theme, as drawn: gantt paints each band at `bandOpacity` (0.2,
  // `diagram-gantt` `layout/metrics.ts`) over the page, so every ratio is taken on that
  // composite. The grid lines and the done bars (both `lightgrey` in the light themes) stay
  // apart from the band as drawn; what is written on it stays readable. Two of D726's raw-colour
  // checks are gone (D730): band 1 against band 3, which are one colour now, and the plain and
  // active bar fills, which are outlined and sit no further from the page than from the band.
  describe('the tinted section bands are distinct as drawn (#1249, D726, D730, D889)', () => {
    // Every theme: v12's, and the new `default` and `dark` (D909), whose bands are held to the
    // same bars though they have no v12 oracle.
    const THEMES: readonly ThemeName[] = [...V12_THEME_NAMES, 'default', 'dark'];
    const BAND_OPACITY = 0.2;
    const BAND = 1.1;
    const MARK = 1.2;
    const AA = 4.5;
    const TINTED = ['sectionBkgColor', 'sectionBkgColor2'] as const;
    const MARKS = ['gridColor', 'doneTaskBkgColor'] as const;
    const INK = ['taskTextOutsideColor', 'titleColor'] as const;
    const rgba = (v: unknown): Rgba => parseColor(String(v))!;
    const resolve = async (name: ThemeName) =>
      createTheme(await loadTheme(name), { diagram: gantt.theme, cssVariables: false });
    const drawn = (theme: Awaited<ReturnType<typeof resolve>>, v: string): Rgba =>
      mixColors(rgba(theme.value(v)), rgba(theme.value('background')), BAND_OPACITY);

    it.each(THEMES.map((n) => [n]))('%s: each tinted band is 1.1:1 from the page', async (name) => {
      const theme = await resolve(name);
      const page = rgba(theme.value('background'));
      for (const v of TINTED)
        expect(contrastRatio(drawn(theme, v), page), `${name}: ${v}`).toBeGreaterThanOrEqual(BAND);
    });

    it.each(THEMES.map((n) => [n]))('%s: band 3 repeats band 1 (zebra)', async (name) => {
      const theme = await resolve(name);
      expect(theme.value('sectionBkgColor2')).toBe(theme.value('sectionBkgColor'));
    });

    it.each(THEMES.map((n) => [n]))(
      '%s: the grid and done bars are 1.2:1 from the band',
      async (name) => {
        const theme = await resolve(name);
        const band = drawn(theme, 'sectionBkgColor');
        for (const v of MARKS)
          expect(contrastRatio(rgba(theme.value(v)), band), `${name}: ${v}`).toBeGreaterThanOrEqual(
            MARK
          );
      }
    );

    it.each(THEMES.map((n) => [n]))('%s: text on the band reads (4.5:1)', async (name) => {
      const theme = await resolve(name);
      const band = drawn(theme, 'sectionBkgColor');
      for (const v of INK)
        expect(contrastRatio(rgba(theme.value(v)), band), `${name}: ${v}`).toBeGreaterThanOrEqual(
          AA
        );
    });

    it.each(THEMES.map((n) => [n]))("%s: an author's sectionBkgColor still wins", async (name) => {
      const theme = createTheme(await loadTheme(name), {
        diagram: gantt.theme,
        cssVariables: false,
        themeVariables: { sectionBkgColor: '#123456' },
      });
      expect(hex(theme.value('sectionBkgColor'), String)).toBe('#123456');
    });

    // The redux and neo bands read the palette (D889), as v12's two colour themes did, so an
    // author's first palette colour moves both tinted bands; light neo lightens it by 5%.
    it.each([
      ['redux-color', '#123456'],
      ['redux', '#123456'],
      ['redux-dark', '#123456'],
      ['redux-dark-color', '#123456'],
      ['neo', '#16416b'],
      ['neo-dark', '#123456'],
    ] as const)("%s: an author's cScale0 moves the tinted bands", async (name, band) => {
      const theme = createTheme(await loadTheme(name), {
        diagram: gantt.theme,
        cssVariables: false,
        themeVariables: { cScale0: '#123456' },
      });
      for (const v of TINTED) expect(hex(theme.value(v), String), v).toBe(band);
    });

    // D909: the new themes' bands are the box border colour as drawn: 10% of it over the page
    // in `default`, 16% in `dark`.
    it.each([
      ['default', 0.1, [240, 241, 252]],
      ['dark', 0.16, [38, 40, 65]],
    ] as const)(
      '%s: a band is drawn as %s of the box border over the page',
      async (name, share, rgb) => {
        const theme = await resolve(name);
        const border = rgba(theme.value('primaryBorderColor'));
        const page = rgba(theme.value('background'));
        const band = drawn(theme, 'sectionBkgColor');
        const want = mixColors(border, page, share);
        for (const i of [0, 1, 2] as const) {
          expect(Math.abs(band[i] - want[i]), name).toBeLessThanOrEqual(1);
          expect(Math.round(want[i]), name).toBe(rgb[i]);
        }
      }
    );

    it.each([
      ['default', '#808080'],
      ['dark', '#333333'],
    ] as const)(
      "%s: an author's primaryBorderColor and background move the tinted bands",
      async (name, band) => {
        const theme = createTheme(await loadTheme(name), {
          diagram: gantt.theme,
          cssVariables: false,
          themeVariables: { primaryBorderColor: '#000000', background: '#ffffff' },
        });
        for (const v of TINTED) expect(hex(theme.value(v), String), v).toBe(band);
      }
    );
  });

  it('v12 draws a clickable label #003163 in every theme: a renderer constant, no variable', () => {
    for (const name of V12_THEME_NAMES)
      expect(hex(v12Vars(name).taskTextClickableColor, String)).toBe('#003163');
  });

  it('names no gantt variable in a theme spec (D331)', () => {
    const dir = `${REPO_ROOT}/packages/core/src/theme/specs`;
    for (const file of readdirSync(dir)) {
      // Code only: a comment may cite where v12 took a colour from.
      const text = readFileSync(`${dir}/${file}`, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      for (const v of GANTT) expect(text, `${file}: ${v}`).not.toMatch(new RegExp(`\\b${v}\\b`));
    }
  });
});
