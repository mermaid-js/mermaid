import { describe, expect, it } from 'vitest';
import { createTheme, loadTheme, THEME_NAMES, type ThemeName } from './index.ts';

// v12 12.2.0 markers.js, written out by hand (D152). Redux themes carry `look: neo` geometry
// (`*-margin` markers); classic themes carry classic geometry.
const NEO = {
  arrowheadGap: 4,
  arrowheadLength: 10.5,
  arrowheadWidth: 12.78,
  circleArrowheadSize: 14,
  circleArrowheadGap: 3.15,
  crossArrowheadSize: 10.4,
  crossArrowheadGap: 2.96,
  crossArrowheadStrokeWidth: 2,
};
const CLASSIC = {
  arrowheadGap: 0,
  arrowheadLength: 8,
  arrowheadWidth: 8,
  circleArrowheadSize: 11,
  circleArrowheadGap: 1.1,
  crossArrowheadSize: 9,
  crossArrowheadGap: 2,
  crossArrowheadStrokeWidth: 2,
};
const DEFAULT = {
  ...NEO,
  arrowheadGap: 3,
  arrowheadLength: 9,
  arrowheadWidth: 8.5,
};
const EXPECTED: Record<ThemeName, typeof NEO> = {
  redux: NEO,
  'redux-color': NEO,
  'redux-dark': NEO,
  'redux-dark-color': NEO,
  default: DEFAULT,
  dark: DEFAULT,
  forest: CLASSIC,
  neutral: CLASSIC,
  base: CLASSIC,
  neo: NEO,
  'neo-dark': NEO,
};

const resolve = async (name: ThemeName, themeVariables?: Record<string, unknown>) => {
  const t = createTheme(await loadTheme(name), { themeVariables });
  return Object.fromEntries(Object.keys(NEO).map((k) => [k, t.number(k)]));
};

describe('arrowhead geometry per theme (D152)', () => {
  it('covers every shipped theme', () => {
    expect(Object.keys(EXPECTED).sort()).toEqual([...THEME_NAMES].sort());
  });

  it.each(THEME_NAMES)('pins the arrowhead values of %s', async (name) => {
    expect(await resolve(name)).toEqual(EXPECTED[name]);
  });

  it('lets themeVariables override them, as numbers or px lengths', async () => {
    const r = await resolve('redux-color', { arrowheadGap: 0, crossArrowheadSize: '20px' });
    expect(r.arrowheadGap).toBe(0);
    expect(r.crossArrowheadSize).toBe(20);
    expect((await resolve('default', { arrowheadGap: 4 })).arrowheadGap).toBe(4);
  });

  it('reads them as numbers only, with no CSS alias on the root', async () => {
    const t = createTheme(await loadTheme('redux-color'));
    t.number('arrowheadGap');
    expect(t.rootStyle()).toEqual({});
  });
});

describe('arrowhead colour per theme (#1161, D680, D907)', () => {
  const FOLLOW_LINE = THEME_NAMES.filter((n) => n !== 'default' && n !== 'dark');

  it.each(FOLLOW_LINE)('follows lineColor in %s', async (name) => {
    const t = createTheme(await loadTheme(name));
    expect(t.value('arrowheadColor')).toBe(t.value('lineColor'));
    const moved = createTheme(await loadTheme(name), { themeVariables: { lineColor: '#aa3300' } });
    expect(moved.value('arrowheadColor')).toBe('#aa3300');
  });

  it('pins darker/brighter arrowheadColor in default and dark, and follows lineColor overrides (D680, D907)', async () => {
    expect(
      createTheme(await loadTheme('default'), { cssVariables: false }).value('arrowheadColor')
    ).toBe('#33375a');
    expect(
      createTheme(await loadTheme('dark'), { cssVariables: false }).value('arrowheadColor')
    ).toBe('#d5d7ee');
    for (const name of ['default', 'dark'] as const) {
      const moved = createTheme(await loadTheme(name), {
        themeVariables: { lineColor: '#aa3300' },
      });
      expect(moved.value('arrowheadColor')).toBe('#aa3300');
    }
  });

  it.each(['forest', 'neutral'] as const)(
    "keeps an author's arrowheadColor in %s",
    async (name) => {
      const t = createTheme(await loadTheme(name), {
        themeVariables: { arrowheadColor: '#123456' },
      });
      expect(t.value('arrowheadColor')).toBe('#123456');
    }
  );
});
