/**
 * #613: the eleven railroad theme variables (the plugin's own table, D331, D335, D516, D540)
 * against their expected values, in the eleven themes v12 has too. The values are the expected
 * values (D658): what v12 12.2.0 draws, as printed from v12, with v13's value where a decision
 * made v13 differ: D516 and D541 (where core resolves a shared variable differently from v12,
 * `secondaryBorderColor`, `secondaryTextColor`, `primaryBorderColor`, `tertiaryBorderColor` or
 * `titleColor`, railroad follows core's value, as v12 followed its own). v12 coloured railroad
 * from one style sheet, `getStyles(themeVariables)` (`styles.ts`), whose colours come from
 * `buildThemeDefaults` over theme-default's variables with the theme's resolved `themeVariables`
 * spread on top, and each variable is read from the CSS rule that draws it. Colours compare as
 * hex.
 *
 * The terminal fill, v12's `secondBkg` over theme-default's variables (`#ffffde` in base, neo,
 * redux and redux-color), is 12.2.0's in all eleven themes.
 */
import { railroad } from '@mermaid-js/diagram-railroad';
import { createTheme, loadTheme, type Theme, type ThemeName } from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { hex } from '../hex.ts';
import { v12Table, type V12Table, V12_THEME_NAMES } from '../v12-calls.ts';

/**
 * The expected value of each railroad variable (D658), per theme (D654’s form): what v12 12.2.0
 * draws, read from v12's diagram styles and printed from v12 (#1613, D863), with v13's value
 * where D516 and D541 made v13 differ.
 */
const V12_DRAWN: V12Table<Record<string, string | undefined>> = {
  overrides: [],
  themes: {
    'redux-color': {
      railroadLineColor: '#000000',
      railroadMarkerFill: '#000000',
      railroadNonTerminalFill: '#ffffff',
      railroadNonTerminalStroke: '#28253d',
      railroadNonTerminalTextColor: '#28253d',
      railroadRuleNameColor: '#28253d',
      railroadSpecialFill: '#ffffff',
      railroadSpecialStroke: '#d9d9d9',
      railroadTerminalFill: '#ffffde',
      railroadTerminalStroke: '#adadad',
      railroadTerminalTextColor: '#28253d',
    },
    redux: {
      railroadLineColor: '#000000',
      railroadMarkerFill: '#000000',
      railroadNonTerminalFill: '#ffffff',
      railroadNonTerminalStroke: '#28253d',
      railroadNonTerminalTextColor: '#28253d',
      railroadRuleNameColor: '#28253d',
      railroadSpecialFill: '#ffffff',
      railroadSpecialStroke: '#d9d9d9',
      railroadTerminalFill: '#ffffde',
      railroadTerminalStroke: '#adadad',
      railroadTerminalTextColor: '#28253d',
    },
    'redux-dark': {
      railroadLineColor: '#cccccc',
      railroadMarkerFill: '#cccccc',
      railroadNonTerminalFill: '#111113',
      railroadNonTerminalStroke: '#cccccc',
      railroadNonTerminalTextColor: '#e0dfdf',
      railroadRuleNameColor: '#dfe0e0',
      railroadSpecialFill: '#201f1f',
      railroadSpecialStroke: '#060606',
      railroadTerminalFill: '#38383e',
      railroadTerminalStroke: '#2f2f2f',
      railroadTerminalTextColor: '#b9b7b7',
    },
    'redux-dark-color': {
      railroadLineColor: '#cccccc',
      railroadMarkerFill: '#cccccc',
      railroadNonTerminalFill: '#111113',
      railroadNonTerminalStroke: '#cccccc',
      railroadNonTerminalTextColor: '#e0dfdf',
      railroadRuleNameColor: '#dfe0e0',
      railroadSpecialFill: '#201f1f',
      railroadSpecialStroke: '#060606',
      railroadTerminalFill: '#38383e',
      railroadTerminalStroke: '#2f2f2f',
      railroadTerminalTextColor: '#b9b7b7',
    },
    default: {
      railroadLineColor: '#333333',
      railroadMarkerFill: '#333333',
      railroadNonTerminalFill: '#ececff',
      railroadNonTerminalStroke: '#c7c7f1',
      railroadNonTerminalTextColor: '#131300',
      railroadRuleNameColor: '#333333',
      railroadSpecialFill: '#f9ffec',
      railroadSpecialStroke: '#e3f1c7',
      railroadTerminalFill: '#ffffde',
      railroadTerminalStroke: '#eeeebc',
      railroadTerminalTextColor: '#000021',
    },
    dark: {
      railroadLineColor: '#d3d3d3',
      railroadMarkerFill: '#d3d3d3',
      railroadNonTerminalFill: '#1f2020',
      railroadNonTerminalStroke: '#cccccc',
      railroadNonTerminalTextColor: '#e0dfdf',
      railroadRuleNameColor: '#f9fffe',
      railroadSpecialFill: '#201f1f',
      railroadSpecialStroke: '#060606',
      railroadTerminalFill: '#474949',
      railroadTerminalStroke: '#2f2f2f',
      railroadTerminalTextColor: '#e0dfdf',
    },
    forest: {
      railroadLineColor: '#000000',
      railroadMarkerFill: '#000000',
      railroadNonTerminalFill: '#cde498',
      railroadNonTerminalStroke: '#abb594',
      railroadNonTerminalTextColor: '#321b67',
      railroadRuleNameColor: '#333333',
      railroadSpecialFill: '#e1efc0',
      railroadSpecialStroke: '#c3cab2',
      railroadTerminalFill: '#cdffb2',
      railroadTerminalStroke: '#b4e599',
      railroadTerminalTextColor: '#32004d',
    },
    neutral: {
      railroadLineColor: '#666666',
      railroadMarkerFill: '#666666',
      railroadNonTerminalFill: '#eeeeee',
      railroadNonTerminalStroke: '#d4d4d4',
      railroadNonTerminalTextColor: '#111111',
      railroadRuleNameColor: '#333333',
      railroadSpecialFill: '#eeeeee',
      railroadSpecialStroke: '#d4d4d4',
      railroadTerminalFill: '#fcfcfc',
      railroadTerminalStroke: '#e3e3e3',
      railroadTerminalTextColor: '#030303',
    },
    base: {
      railroadLineColor: '#0b0b0b',
      railroadMarkerFill: '#0b0b0b',
      railroadNonTerminalFill: '#fff4dd',
      railroadNonTerminalStroke: '#d9cfbc',
      railroadNonTerminalTextColor: '#333333',
      railroadRuleNameColor: '#333333',
      railroadSpecialFill: '#f6f9ff',
      railroadSpecialStroke: '#d2d4d9',
      railroadTerminalFill: '#ffffde',
      railroadTerminalStroke: '#cfbcd9',
      railroadTerminalTextColor: '#333333',
    },
    neo: {
      railroadLineColor: '#000000',
      railroadMarkerFill: '#000000',
      railroadNonTerminalFill: '#ffffff',
      railroadNonTerminalStroke: '#b3b3b3',
      railroadNonTerminalTextColor: '#333333',
      railroadRuleNameColor: '#000000',
      railroadSpecialFill: '#ffffff',
      railroadSpecialStroke: '#e6e6e6',
      railroadTerminalFill: '#ffffde',
      railroadTerminalStroke: '#b3b3b3',
      railroadTerminalTextColor: '#333333',
    },
    'neo-dark': {
      railroadLineColor: '#cccccc',
      railroadMarkerFill: '#cccccc',
      railroadNonTerminalFill: '#2a2020',
      railroadNonTerminalStroke: '#cccccc',
      railroadNonTerminalTextColor: '#e0dfdf',
      railroadRuleNameColor: '#dfe0e0',
      railroadSpecialFill: '#201f1f',
      railroadSpecialStroke: '#4d4c4c',
      railroadTerminalFill: '#584343',
      railroadTerminalStroke: '#6c6d6d',
      railroadTerminalTextColor: '#b9b7b7',
    },
  },
};

const v12Drawn = v12Table('v12Drawn', V12_DRAWN);

async function v13Theme(name: string): Promise<Theme> {
  return createTheme(await loadTheme(name as ThemeName), {
    diagram: railroad.theme,
    cssVariables: false,
  });
}

const NAMES = Object.keys(railroad.theme.vars);

describe('railroad theme variables against their expected values (#613, D516, D541)', () => {
  it('covers every colour v12’s railroad styles draw', () => {
    expect(NAMES.sort()).toEqual(Object.keys(v12Drawn('default')).sort());
  });

  it('draws the expected value of every variable in all eleven themes', async () => {
    const found: string[] = [];
    for (const name of V12_THEME_NAMES) {
      const old = v12Drawn(name);
      const theme = await v13Theme(name);
      for (const n of NAMES) {
        const now = hex(theme.value(n));
        if (now !== old[n]) found.push(`${name}/${n} v13 ${now} expected ${old[n]}`);
      }
    }
    expect(found).toEqual([]);
  });

  it('fills terminals as 12.2.0 in all eleven themes (v12’s secondBkg)', async () => {
    const fills: Record<string, string | undefined> = {};
    for (const name of V12_THEME_NAMES) {
      expect(hex((await v13Theme(name)).value('railroadTerminalFill')), name).toBe(
        v12Drawn(name).railroadTerminalFill
      );
      fills[name] = v12Drawn(name).railroadTerminalFill;
    }
    for (const name of ['base', 'neo', 'redux', 'redux-color']) expect(fills[name]).toBe('#ffffde');
  });
});
