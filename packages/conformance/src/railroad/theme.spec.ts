/**
 * #613: the eleven railroad theme variables (the plugin's own table, D331, D335, D516, D540)
 * against what v12 12.2.0 draws, in all eleven themes (D151: v12 is the oracle). v12 coloured
 * railroad from one style sheet, `getStyles(themeVariables)` (`styles.ts`), whose colours come
 * from `buildThemeDefaults` over theme-default's variables with the theme's resolved
 * `themeVariables` spread on top; the oracle's own `getStyles` gives that sheet, and each
 * variable is read from the CSS rule that draws it. Colours compare as hex.
 *
 * A railroad variable whose v12 value is its shared variable's (`SHARED`) and whose v13 value is
 * v13's value of that same shared variable is no railroad difference: core resolves the shared
 * variable (its own decisions and oracle specs), and railroad follows it as v12 did. Every
 * other pair that differs is in `DIFFERENCES` with the decision that makes it, and the list has
 * to match the differences found exactly, so none is unlisted and none is stale. It is empty:
 * the terminal fill, v12's `secondBkg` over theme-default's variables (`#ffffde` in base, neo,
 * redux and redux-color), is 12.2.0's in all eleven themes.
 */
import { railroad } from '@mermaid-js/diagram-railroad';
import {
  THEME_NAMES,
  createTheme,
  loadTheme,
  type Theme,
  type ThemeName,
} from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { hex } from '../hex.ts';
import { v12Table, type V12Table } from '../v12-calls.ts';

/**
 * What v12 12.2.0 draws, as the `v12Drawn` of the spec read it from v12's diagram styles, per
 * theme, each value with no override and the overrides that change it (D654’s form); printed once
 * from v12 (#1613, D863).
 */
const V12_DRAWN: V12Table<Record<string, string | undefined>> = {
  overrides: [],
  themes: {
    'redux-color': {
      railroadLineColor: '#000000',
      railroadMarkerFill: '#000000',
      railroadNonTerminalFill: '#ffffff',
      railroadNonTerminalStroke: '#171717',
      railroadNonTerminalTextColor: '#28253d',
      railroadRuleNameColor: '#000000',
      railroadSpecialFill: '#ffffff',
      railroadSpecialStroke: '#e6e6e6',
      railroadTerminalFill: '#ffffde',
      railroadTerminalStroke: '#b3b3b3',
      railroadTerminalTextColor: '#333333',
    },
    redux: {
      railroadLineColor: '#000000',
      railroadMarkerFill: '#000000',
      railroadNonTerminalFill: '#ffffff',
      railroadNonTerminalStroke: '#171717',
      railroadNonTerminalTextColor: '#28253d',
      railroadRuleNameColor: '#000000',
      railroadSpecialFill: '#ffffff',
      railroadSpecialStroke: '#e6e6e6',
      railroadTerminalFill: '#ffffde',
      railroadTerminalStroke: '#b3b3b3',
      railroadTerminalTextColor: '#333333',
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
      railroadTerminalTextColor: '#b8b6b6',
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
      railroadTerminalTextColor: '#b8b6b6',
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
      railroadTerminalTextColor: '#b8b6b6',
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
      railroadNonTerminalStroke: '#eeddbb',
      railroadNonTerminalTextColor: '#333333',
      railroadRuleNameColor: '#090600',
      railroadSpecialFill: '#f6f9ff',
      railroadSpecialStroke: '#cfdbf3',
      railroadTerminalFill: '#ffffde',
      railroadTerminalStroke: '#ddbbee',
      railroadTerminalTextColor: '#0b2200',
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
      railroadSpecialStroke: '#060606',
      railroadTerminalFill: '#584343',
      railroadTerminalStroke: '#2f2f2f',
      railroadTerminalTextColor: '#b8b6b6',
    },
  },
};

const v12Drawn = v12Table('v12Drawn', V12_DRAWN);

/**
 * v12 12.2.0's resolved theme variables (`getConfig().themeVariables`) that this spec reads, per
 * theme, each value with no override and the overrides that change it (D654’s form); printed once
 * from v12 (#1613, D863).
 */
const V12_VARS: V12Table = {
  overrides: [],
  themes: {
    'redux-color': {
      primaryBorderColor: 'hsl(247.5, 0%, 9.2156862745%)',
      titleColor: '#000000',
      tertiaryBorderColor: 'hsl(0, 0%, 90%)',
      secondaryBorderColor: 'hsl(-120, 0%, 70%)',
      secondaryTextColor: '#333333',
    },
    redux: {
      primaryBorderColor: 'hsl(247.5, 0%, 9.2156862745%)',
      titleColor: '#000000',
      tertiaryBorderColor: 'hsl(0, 0%, 90%)',
      secondaryBorderColor: 'hsl(-120, 0%, 70%)',
      secondaryTextColor: '#333333',
    },
    'redux-dark': {
      secondaryTextColor: 'rgb(183.8476190475, 181.5523809523, 181.5523809523)',
    },
    'redux-dark-color': {
      secondaryTextColor: 'rgb(183.8476190475, 181.5523809523, 181.5523809523)',
    },
    default: {},
    dark: {
      secondaryTextColor: 'rgb(183.8476190475, 181.5523809523, 181.5523809523)',
    },
    forest: {},
    neutral: {},
    base: {
      primaryBorderColor: 'hsl(40.5882352941, 60%, 83.3333333333%)',
      titleColor: 'rgb(8.5000000002, 5.7500000001, 0)',
      tertiaryBorderColor: 'hsl(220.5882352941, 60%, 88.3333333333%)',
      secondaryBorderColor: 'hsl(-79.4117647059, 60%, 83.3333333333%)',
      secondaryTextColor: 'rgb(11.0000000001, 34.0000000002, 0)',
    },
    neo: {},
    'neo-dark': {
      tertiaryBorderColor: 'hsl(20, 0%, 2.3529411765%)',
      secondaryBorderColor: 'hsl(180, 0%, 18.3529411765%)',
      secondaryTextColor: 'rgb(183.8476190475, 181.5523809523, 181.5523809523)',
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

/**
 * The shared variable each railroad variable follows in v12 (`buildThemeDefaults`'s `a ?? b`,
 * read as `a`: every theme writes it) and in v13 (the table's light rule). The terminal fill,
 * v12's `secondBkg`, has no shared counterpart in core and is compared on its own.
 */
const SHARED: Readonly<Record<string, string>> = {
  railroadTerminalStroke: 'secondaryBorderColor',
  railroadTerminalTextColor: 'secondaryTextColor',
  railroadNonTerminalFill: 'mainBkg',
  railroadNonTerminalStroke: 'primaryBorderColor',
  railroadNonTerminalTextColor: 'primaryTextColor',
  railroadLineColor: 'lineColor',
  railroadMarkerFill: 'lineColor',
  railroadSpecialFill: 'tertiaryColor',
  railroadSpecialStroke: 'tertiaryBorderColor',
  railroadRuleNameColor: 'titleColor',
};

async function v13Theme(name: string): Promise<Theme> {
  return createTheme(await loadTheme(name as ThemeName), {
    diagram: railroad.theme,
    cssVariables: false,
  });
}

/** `theme/variable` → the decision that makes v13 draw it differently from v12 (none). */
const DIFFERENCES: Readonly<Record<string, string>> = {};

// D907: default and dark were replaced in v13
const V12_THEMES = THEME_NAMES.filter((n) => n !== 'default' && n !== 'dark');

const NAMES = Object.keys(railroad.theme.vars);

describe('railroad theme variables against v12 12.2.0 (#613, D516, D541)', () => {
  it('covers every colour v12’s railroad styles draw', () => {
    expect(NAMES.sort()).toEqual(Object.keys(v12Drawn('default')).sort());
  });

  it('differs from what v12 draws only where a decision says so', async () => {
    const found: string[] = [];
    for (const name of V12_THEMES) {
      const old = v12Drawn(name);
      const theme = await v13Theme(name);
      const shared = v12Vars(name);
      for (const n of NAMES) {
        const now = hex(theme.value(n));
        if (now === old[n]) continue;
        // Core's own value of the shared variable differs from v12's: railroad follows it.
        const from = SHARED[n];
        if (from && old[n] === hex(shared[from]) && now === hex(theme.value(from))) continue;
        found.push(`${name}/${n} v13 ${now} v12 ${old[n]}`);
      }
    }
    expect(found.sort()).toEqual(Object.keys(DIFFERENCES).sort());
  });

  it('fills terminals as 12.2.0 in all v12-compatible themes (v12’s secondBkg)', async () => {
    const fills: Record<string, string | undefined> = {};
    for (const name of V12_THEMES) {
      expect(hex((await v13Theme(name)).value('railroadTerminalFill')), name).toBe(
        v12Drawn(name).railroadTerminalFill
      );
      fills[name] = v12Drawn(name).railroadTerminalFill;
    }
    for (const name of ['base', 'neo', 'redux', 'redux-color']) expect(fills[name]).toBe('#ffffde');
  });
});
