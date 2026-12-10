/**
 * #327: the journey theme variables against v12 12.2.0's resolved `getThemeVariables()`
 * (D151: v12 is the oracle). `fillType0`–`fillType7` are each theme's v12 value (GAPS "Hue
 * rotation": literals, as the DSL has no hue turn); `faceColor` is v12's `.face` fallback,
 * which no v12 theme overrides; `actor0`–`actor5` have no value in any theme (D249), so the
 * renderer uses `journey.actorColours`.
 */
import { THEME_NAMES, createTheme, loadTheme } from '@mermaid-js/core/theme';
import { DIAGRAM_TABLES } from '../diagram-themes.ts';
import { describe, expect, it } from 'vitest';
import { hex } from '../hex.ts';
import { v12Table, varies, type V12Table } from '../v12-calls.ts';

/**
 * v12 12.2.0's resolved theme variables (`getConfig().themeVariables`) that this spec reads, per
 * theme, each value with no override and the overrides that change it (D654’s form); printed once
 * from v12 (#1613, D863).
 */
const V12_VARS: V12Table = {
  overrides: ['{"primaryColor":"#1d3557","secondaryColor":"#a8dadc"}'],
  themes: {
    'redux-color': {
      fillType0: '#FDF4FF',
      fillType1: '#F0FDFA',
      fillType2: '#FFF7ED',
      fillType3: '#ECFEFF',
      fillType4: '#F0FDF4',
      fillType5: '#F5F3FF',
      fillType6: '#FEF2F2',
      fillType7: '#FEFCE8',
      faceColor: undefined,
      actor0: undefined,
      actor1: undefined,
      actor2: undefined,
      actor3: undefined,
      actor4: undefined,
      actor5: undefined,
    },
    redux: {
      fillType0: '#ECECFE',
      fillType1: '#E9E9F1',
      fillType2: 'hsl(304, 90%, 96.0784313725%)',
      fillType3: 'hsl(304, 22.2222222222%, 92.9411764706%)',
      fillType4: 'hsl(176, 90%, 96.0784313725%)',
      fillType5: 'hsl(176, 22.2222222222%, 92.9411764706%)',
      fillType6: 'hsl(8, 90%, 96.0784313725%)',
      fillType7: 'hsl(8, 22.2222222222%, 92.9411764706%)',
      faceColor: undefined,
      actor0: undefined,
      actor1: undefined,
      actor2: undefined,
      actor3: undefined,
      actor4: undefined,
      actor5: undefined,
    },
    'redux-dark': {
      fillType0: '#1f2020',
      fillType1: 'hsl(180, 1.5873015873%, 28.3529411765%)',
      fillType2: 'hsl(244, 1.5873015873%, 12.3529411765%)',
      fillType3: 'hsl(244, 1.5873015873%, 28.3529411765%)',
      fillType4: 'hsl(116, 1.5873015873%, 12.3529411765%)',
      fillType5: 'hsl(116, 1.5873015873%, 28.3529411765%)',
      fillType6: 'hsl(308, 1.5873015873%, 12.3529411765%)',
      fillType7: 'hsl(308, 1.5873015873%, 28.3529411765%)',
      faceColor: undefined,
      actor0: undefined,
      actor1: undefined,
      actor2: undefined,
      actor3: undefined,
      actor4: undefined,
      actor5: undefined,
    },
    'redux-dark-color': {
      fillType0: '#701a75',
      fillType1: '#134e4a',
      fillType2: '#7c2d12',
      fillType3: '#581c87',
      fillType4: '#14532d',
      fillType5: '#4c1d95',
      fillType6: '#7f1d1d',
      fillType7: '#713f12',
      faceColor: undefined,
      actor0: undefined,
      actor1: undefined,
      actor2: undefined,
      actor3: undefined,
      actor4: undefined,
      actor5: undefined,
    },
    default: {
      fillType0: '#ECECFF',
      fillType1: '#ffffde',
      fillType2: 'hsl(304, 100%, 96.2745098039%)',
      fillType3: 'hsl(124, 100%, 93.5294117647%)',
      fillType4: 'hsl(176, 100%, 96.2745098039%)',
      fillType5: 'hsl(-4, 100%, 93.5294117647%)',
      fillType6: 'hsl(8, 100%, 96.2745098039%)',
      fillType7: 'hsl(188, 100%, 93.5294117647%)',
      faceColor: undefined,
      actor0: undefined,
      actor1: undefined,
      actor2: undefined,
      actor3: undefined,
      actor4: undefined,
      actor5: undefined,
    },
    dark: {
      fillType0: '#1f2020',
      fillType1: 'hsl(180, 1.5873015873%, 28.3529411765%)',
      fillType2: 'hsl(244, 1.5873015873%, 12.3529411765%)',
      fillType3: 'hsl(244, 1.5873015873%, 28.3529411765%)',
      fillType4: 'hsl(116, 1.5873015873%, 12.3529411765%)',
      fillType5: 'hsl(116, 1.5873015873%, 28.3529411765%)',
      fillType6: 'hsl(308, 1.5873015873%, 12.3529411765%)',
      fillType7: 'hsl(308, 1.5873015873%, 28.3529411765%)',
      faceColor: undefined,
      actor0: undefined,
      actor1: undefined,
      actor2: undefined,
      actor3: undefined,
      actor4: undefined,
      actor5: undefined,
    },
    forest: {
      fillType0: '#cde498',
      fillType1: '#cdffb2',
      fillType2: 'hsl(142.1578947368, 58.4615384615%, 74.5098039216%)',
      fillType3: 'hsl(162.961038961, 100%, 84.9019607843%)',
      fillType4: 'hsl(14.1578947368, 58.4615384615%, 74.5098039216%)',
      fillType5: 'hsl(34.961038961, 100%, 84.9019607843%)',
      fillType6: 'hsl(206.1578947368, 58.4615384615%, 74.5098039216%)',
      fillType7: 'hsl(226.961038961, 100%, 84.9019607843%)',
      faceColor: undefined,
      actor0: undefined,
      actor1: undefined,
      actor2: undefined,
      actor3: undefined,
      actor4: undefined,
      actor5: undefined,
    },
    neutral: {
      fillType0: '#eee',
      fillType1: 'hsl(0, 0%, 98.9215686275%)',
      fillType2: 'hsl(64, 0%, 93.3333333333%)',
      fillType3: 'hsl(64, 0%, 98.9215686275%)',
      fillType4: 'hsl(-64, 0%, 93.3333333333%)',
      fillType5: 'hsl(-64, 0%, 98.9215686275%)',
      fillType6: 'hsl(128, 0%, 93.3333333333%)',
      fillType7: 'hsl(128, 0%, 98.9215686275%)',
      faceColor: undefined,
      actor0: undefined,
      actor1: undefined,
      actor2: undefined,
      actor3: undefined,
      actor4: undefined,
      actor5: undefined,
    },
    base: {
      fillType0: varies({
        none: '#fff4dd',
        '{"primaryColor":"#1d3557","secondaryColor":"#a8dadc"}': '#1d3557',
      }),
      fillType1: varies({
        none: 'hsl(-79.4117647059, 100%, 93.3333333333%)',
        '{"primaryColor":"#1d3557","secondaryColor":"#a8dadc"}': '#a8dadc',
      }),
      fillType2: 'hsl(104.5882352941, 100%, 93.3333333333%)',
      fillType3: 'hsl(-15.4117647059, 100%, 93.3333333333%)',
      fillType4: 'hsl(-23.4117647059, 100%, 93.3333333333%)',
      fillType5: 'hsl(-143.4117647059, 100%, 93.3333333333%)',
      fillType6: 'hsl(168.5882352941, 100%, 93.3333333333%)',
      fillType7: 'hsl(48.5882352941, 100%, 93.3333333333%)',
      faceColor: undefined,
      actor0: undefined,
      actor1: undefined,
      actor2: undefined,
      actor3: undefined,
      actor4: undefined,
      actor5: undefined,
    },
    neo: {
      fillType0: '#ECECFE',
      fillType1: '#E9E9F1',
      fillType2: 'hsl(304, 90%, 96.0784313725%)',
      fillType3: 'hsl(304, 22.2222222222%, 92.9411764706%)',
      fillType4: 'hsl(176, 90%, 96.0784313725%)',
      fillType5: 'hsl(176, 22.2222222222%, 92.9411764706%)',
      fillType6: 'hsl(8, 90%, 96.0784313725%)',
      fillType7: 'hsl(8, 22.2222222222%, 92.9411764706%)',
      faceColor: undefined,
      actor0: undefined,
      actor1: undefined,
      actor2: undefined,
      actor3: undefined,
      actor4: undefined,
      actor5: undefined,
    },
    'neo-dark': {
      fillType0: '#1f2020',
      fillType1: 'hsl(180, 1.5873015873%, 28.3529411765%)',
      fillType2: 'hsl(244, 1.5873015873%, 12.3529411765%)',
      fillType3: 'hsl(244, 1.5873015873%, 28.3529411765%)',
      fillType4: 'hsl(116, 1.5873015873%, 12.3529411765%)',
      fillType5: 'hsl(116, 1.5873015873%, 28.3529411765%)',
      fillType6: 'hsl(308, 1.5873015873%, 12.3529411765%)',
      fillType7: 'hsl(308, 1.5873015873%, 28.3529411765%)',
      faceColor: undefined,
      actor0: undefined,
      actor1: undefined,
      actor2: undefined,
      actor3: undefined,
      actor4: undefined,
      actor5: undefined,
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

const FILLS = Array.from({ length: 8 }, (_, i) => `fillType${i}`);
const ACTORS = Array.from({ length: 6 }, (_, i) => `actor${i}`);

// D907: default and dark were replaced in v13
const V12_THEMES = THEME_NAMES.filter((n) => n !== 'default' && n !== 'dark');

describe('journey theme variables against v12 12.2.0 (#327, D249)', () => {
  it.each(V12_THEMES.map((n) => [n]))('%s: fillType0–7 are v12’s', async (name) => {
    const old = v12Vars(name);
    const theme = createTheme(await loadTheme(name), {
      diagram: DIAGRAM_TABLES.journey,
      cssVariables: false,
    });
    expect(FILLS.map((f) => hex(theme.value(f)))).toEqual(FILLS.map((f) => hex(old[f])));
  });

  it.each(THEME_NAMES.map((n) => [n]))(
    '%s: faceColor is v12’s fallback, actors unset',
    async (name) => {
      const old = v12Vars(name);
      const theme = createTheme(await loadTheme(name), {
        diagram: DIAGRAM_TABLES.journey,
        cssVariables: false,
      });
      expect(old.faceColor).toBeUndefined();
      expect(hex(theme.value('faceColor'))).toBe('#fff8dc');
      for (const a of ACTORS) {
        expect(old[a], a).toBeUndefined();
        expect(theme.value(a), a).toBe('currentColor');
      }
    }
  );

  it('base: fillType0 and fillType1 follow a custom primaryColor and secondaryColor, as v12', async () => {
    const themeVariables = { primaryColor: '#1d3557', secondaryColor: '#a8dadc' };
    const old = v12Vars('base', themeVariables);
    const theme = createTheme(await loadTheme('base'), {
      diagram: DIAGRAM_TABLES.journey,
      themeVariables,
      cssVariables: false,
    });
    expect([hex(theme.value('fillType0')), hex(theme.value('fillType1'))]).toEqual([
      hex(old.fillType0),
      hex(old.fillType1),
    ]);
  });
});
