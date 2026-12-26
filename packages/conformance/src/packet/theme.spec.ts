/**
 * #462: packet's ten theme variables (the plugin's own table, D331, D335, D540) against their
 * expected values, in the eleven themes v12 has too. The values are the expected values (D658):
 * what v12 12.2.0 draws, as printed from v12, with v13's value where a decision made v13 differ.
 * "What v12 draws" is the CSS v12's own packet `styles()` writes for a theme's resolved
 * `themeVariables` (`styles.ts:18-44`:
 * `cleanAndMerge(defaultPacketStyleOptions, themeVariables.packet)`), read back property by
 * property. Colours compare as hex, lengths as px numbers.
 *
 * The decisions that made v13 differ:
 * - D333(b): `neo-dark`, `redux-dark` and `redux-dark-color` take the dark entry (the theme's
 *   own `primaryTextColor` inks on its `background`), where v12 draws black on `#efefef` on a
 *   dark page;
 * - D541: `forest` takes the light entry (black on `#efefef`), as no trait separates it from
 *   `default`, where v12 forest reads its own `primaryTextColor` and `mainBkg`.
 */
import { packet } from '@mermaid-js/diagram-packet';
import { createTheme, loadTheme, type Theme, type ThemeName } from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { hex } from '../hex.ts';
import { v12Table, varies, type V12Table, V12_THEME_NAMES } from '../v12-calls.ts';

/**
 * The expected values (D658), per theme, each value with no override and the overrides that
 * change it (D654’s form): what v12 12.2.0 draws, as the `v12Drawn` of the spec read it from
 * v12's diagram styles, printed from v12 (#1613, D863), with v13's value where D333(b) or D541
 * made v13 differ.
 */
const V12_DRAWN: V12Table<Drawn> = {
  overrides: [
    '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}',
    '{"packet":{"labelColor":"#123456"}}',
    '{"primaryTextColor":"#1d3557"}',
  ],
  themes: {
    default: {
      byteFontSize: '10px',
      startByteColor: varies({
        none: 'black',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#ff0000',
      }),
      endByteColor: 'black',
      labelColor: varies({
        none: 'black',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#123456',
      }),
      labelFontSize: '12px',
      titleColor: 'black',
      titleFontSize: varies({
        none: '14px',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '20px',
      }),
      blockStrokeColor: 'black',
      blockStrokeWidth: varies({
        none: '1',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '3',
      }),
      blockFillColor: varies({
        none: '#efefef',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#abcdef',
      }),
    },
    'redux-color': {
      startByteColor: varies({
        none: 'black',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#ff0000',
      }),
      endByteColor: 'black',
      labelColor: varies({
        none: 'black',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#123456',
      }),
      titleColor: 'black',
      blockStrokeColor: 'black',
      blockFillColor: varies({
        none: '#efefef',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#abcdef',
      }),
      byteFontSize: '10px',
      labelFontSize: '12px',
      titleFontSize: varies({
        none: '14px',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '20px',
      }),
      blockStrokeWidth: varies({
        none: '1',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '3',
      }),
    },
    redux: {
      startByteColor: varies({
        none: 'black',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#ff0000',
      }),
      endByteColor: 'black',
      labelColor: varies({
        none: 'black',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#123456',
      }),
      titleColor: 'black',
      blockStrokeColor: 'black',
      blockFillColor: varies({
        none: '#efefef',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#abcdef',
      }),
      byteFontSize: '10px',
      labelFontSize: '12px',
      titleFontSize: varies({
        none: '14px',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '20px',
      }),
      blockStrokeWidth: varies({
        none: '1',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '3',
      }),
    },
    'redux-dark': {
      startByteColor: varies({
        none: '#e0dfdf',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#ff0000',
      }),
      endByteColor: '#e0dfdf',
      labelColor: varies({
        none: '#e0dfdf',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#123456',
      }),
      titleColor: '#e0dfdf',
      blockStrokeColor: '#e0dfdf',
      blockFillColor: varies({
        none: '#333333',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#abcdef',
      }),
      byteFontSize: '10px',
      labelFontSize: '12px',
      titleFontSize: varies({
        none: '14px',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '20px',
      }),
      blockStrokeWidth: varies({
        none: '1',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '3',
      }),
    },
    'redux-dark-color': {
      startByteColor: varies({
        none: '#e0dfdf',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#ff0000',
      }),
      endByteColor: '#e0dfdf',
      labelColor: varies({
        none: '#e0dfdf',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#123456',
      }),
      titleColor: '#e0dfdf',
      blockStrokeColor: '#e0dfdf',
      blockFillColor: varies({
        none: '#333333',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#abcdef',
      }),
      byteFontSize: '10px',
      labelFontSize: '12px',
      titleFontSize: varies({
        none: '14px',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '20px',
      }),
      blockStrokeWidth: varies({
        none: '1',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '3',
      }),
    },
    dark: {
      startByteColor: varies({
        none: '#e0dfdf',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#ff0000',
        '{"primaryTextColor":"#1d3557"}': '#1d3557',
      }),
      endByteColor: varies({
        none: '#e0dfdf',
        '{"primaryTextColor":"#1d3557"}': '#1d3557',
      }),
      labelColor: varies({
        none: '#e0dfdf',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#123456',
        '{"packet":{"labelColor":"#123456"}}': '#123456',
        '{"primaryTextColor":"#1d3557"}': '#1d3557',
      }),
      titleColor: varies({
        none: '#e0dfdf',
        '{"primaryTextColor":"#1d3557"}': '#1d3557',
      }),
      blockStrokeColor: varies({
        none: '#e0dfdf',
        '{"primaryTextColor":"#1d3557"}': '#1d3557',
      }),
      blockFillColor: varies({
        none: '#333',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#abcdef',
      }),
      byteFontSize: '10px',
      labelFontSize: '12px',
      titleFontSize: varies({
        none: '14px',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '20px',
      }),
      blockStrokeWidth: varies({
        none: '1',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '3',
      }),
    },
    forest: {
      startByteColor: varies({
        none: '#000000',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#ff0000',
      }),
      endByteColor: '#000000',
      labelColor: varies({
        none: '#000000',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#123456',
      }),
      titleColor: '#000000',
      blockStrokeColor: '#000000',
      blockFillColor: varies({
        none: '#efefef',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#abcdef',
      }),
      byteFontSize: '10px',
      labelFontSize: '12px',
      titleFontSize: varies({
        none: '14px',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '20px',
      }),
      blockStrokeWidth: varies({
        none: '1',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '3',
      }),
    },
    neutral: {
      startByteColor: varies({
        none: 'black',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#ff0000',
      }),
      endByteColor: 'black',
      labelColor: varies({
        none: 'black',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#123456',
      }),
      titleColor: 'black',
      blockStrokeColor: 'black',
      blockFillColor: varies({
        none: '#efefef',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#abcdef',
      }),
      byteFontSize: '10px',
      labelFontSize: '12px',
      titleFontSize: varies({
        none: '14px',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '20px',
      }),
      blockStrokeWidth: varies({
        none: '1',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '3',
      }),
    },
    base: {
      startByteColor: varies({
        none: 'black',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#ff0000',
      }),
      endByteColor: 'black',
      labelColor: varies({
        none: 'black',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#123456',
      }),
      titleColor: 'black',
      blockStrokeColor: 'black',
      blockFillColor: varies({
        none: '#efefef',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#abcdef',
      }),
      byteFontSize: '10px',
      labelFontSize: '12px',
      titleFontSize: varies({
        none: '14px',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '20px',
      }),
      blockStrokeWidth: varies({
        none: '1',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '3',
      }),
    },
    neo: {
      startByteColor: varies({
        none: 'black',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#ff0000',
      }),
      endByteColor: 'black',
      labelColor: varies({
        none: 'black',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#123456',
      }),
      titleColor: 'black',
      blockStrokeColor: 'black',
      blockFillColor: varies({
        none: '#efefef',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#abcdef',
      }),
      byteFontSize: '10px',
      labelFontSize: '12px',
      titleFontSize: varies({
        none: '14px',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '20px',
      }),
      blockStrokeWidth: varies({
        none: '1',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '3',
      }),
    },
    'neo-dark': {
      startByteColor: varies({
        none: '#e0dfdf',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#ff0000',
      }),
      endByteColor: '#e0dfdf',
      labelColor: varies({
        none: '#e0dfdf',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#123456',
      }),
      titleColor: '#e0dfdf',
      blockStrokeColor: '#e0dfdf',
      blockFillColor: varies({
        none: '#333333',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '#abcdef',
      }),
      byteFontSize: '10px',
      labelFontSize: '12px',
      titleFontSize: varies({
        none: '14px',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '20px',
      }),
      blockStrokeWidth: varies({
        none: '1',
        '{"packet":{"labelColor":"#123456","blockFillColor":"#abcdef","startByteColor":"#ff0000","titleFontSize":"20px","blockStrokeWidth":"3"}}':
          '3',
      }),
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
    'redux-color': {},
    redux: {},
    'redux-dark': {
      primaryTextColor: '#e0dfdf',
      background: '#333',
    },
    'redux-dark-color': {
      primaryTextColor: '#e0dfdf',
      background: '#333',
    },
    default: {},
    dark: {
      primaryTextColor: '#e0dfdf',
      background: '#333',
    },
    forest: {},
    neutral: {},
    base: {},
    neo: {},
    'neo-dark': {
      primaryTextColor: '#e0dfdf',
      background: '#333',
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

type Drawn = Record<string, string>;

const VARS = packet.theme.vars;
/** v12's ten keys; v13's own slot variables (D909) have no nested key and no v12 value. */
const NAMES = Object.keys(VARS).filter((n) => VARS[n]!.nested !== undefined);
/** Flat v13 name → v12's key in the `packet` block (the table's `nested`). */
const NESTED = Object.fromEntries(NAMES.map((flat) => [flat, VARS[flat]!.nested!]));
const isColour = (name: string): boolean => VARS[name]?.kind === 'color';
const COLOURS = NAMES.filter(isColour);
const LENGTHS = NAMES.filter((n) => !isColour(n));

/** v13's value of a flat variable in v12's terms: hex for a colour, px number for a length. */
function v13Value(t: Theme, name: string): string | number | undefined {
  return isColour(name) ? hex(t.value(name)) : t.number(name);
}

/** The same for an expected value: the value of the variable's nested key in a {@link v12Drawn}. */
function v12Value(drawn: Drawn, name: string): string | number | undefined {
  const v = drawn[NESTED[name]!];
  return isColour(name) ? hex(v) : Number.parseFloat(String(v));
}

async function v13Theme(
  name: string,
  themeVariables?: Readonly<Record<string, unknown>>
): Promise<Theme> {
  return createTheme(await loadTheme(name as ThemeName), {
    diagram: packet.theme,
    cssVariables: false,
    ...(themeVariables ? { themeVariables } : {}),
  });
}

const DARK_THEMES = ['classic-dark', 'neo-dark', 'redux-dark', 'redux-dark-color'];

describe('packet theme variables against their expected values (#462, D333(b), D541, D658)', () => {
  it('covers v12’s whole packet style block: six colours, four lengths', () => {
    expect(NAMES).toHaveLength(10);
    expect(Object.values(NESTED).sort()).toEqual(Object.keys(v12Drawn('default')).sort());
    expect(COLOURS).toHaveLength(6);
  });

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: every packet variable is the expected value',
    async (name) => {
      const old = v12Drawn(name);
      const theme = await v13Theme(name);
      expect(Object.fromEntries(NAMES.map((n) => [n, v13Value(theme, n)]))).toEqual(
        Object.fromEntries(NAMES.map((n) => [n, v12Value(old, n)]))
      );
    }
  );

  it.each(DARK_THEMES.map((n) => [n]))(
    '%s: inks are the theme’s primaryTextColor, the fill its background (the dark entry)',
    async (name) => {
      const theme = await v13Theme(name);
      const own = v12Vars(name);
      for (const n of COLOURS) {
        const from = n === 'packetBlockFillColor' ? 'background' : 'primaryTextColor';
        expect(v13Value(theme, n), `${name}/${n}`).toBe(hex(own[from]));
      }
    }
  );

  it('forest: black on #efefef, default’s (the light entry, D541)', async () => {
    const forest = await v13Theme('forest');
    const old = v12Drawn('default');
    for (const n of COLOURS) expect(v13Value(forest, n), n).toBe(v12Value(old, n));
  });

  it('the four lengths are v12’s in every theme', async () => {
    for (const name of V12_THEME_NAMES) {
      const theme = await v13Theme(name);
      expect(
        LENGTHS.map((n) => v13Value(theme, n)),
        name
      ).toEqual(LENGTHS.map((n) => v12Value(v12Drawn(name), n)));
    }
  });

  // v12 merges an author's `themeVariables` over the theme's own (`applyOverride`, key by key in
  // a nested object), so a nested value wins in every theme and the other keys keep the theme's.
  const NESTED_OVERRIDE = {
    packet: {
      labelColor: '#123456',
      blockFillColor: '#abcdef',
      startByteColor: '#ff0000',
      titleFontSize: '20px',
      blockStrokeWidth: '3',
    },
  };
  const OVERRIDDEN = NAMES.filter((n) => NESTED[n]! in NESTED_OVERRIDE.packet);

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: a nested themeVariables.packet value wins, as in v12 (D335, D540)',
    async (name) => {
      const old = v12Drawn(name, NESTED_OVERRIDE);
      const theme = await v13Theme(name, NESTED_OVERRIDE);
      expect(OVERRIDDEN).toHaveLength(5);
      expect(Object.fromEntries(OVERRIDDEN.map((n) => [n, v13Value(theme, n)]))).toEqual(
        Object.fromEntries(OVERRIDDEN.map((n) => [n, v12Value(old, n)]))
      );
    }
  );

  it('classic-dark: a nested value leaves the other keys on the theme’s block, as in v12', async () => {
    const vars = { packet: { labelColor: '#123456' } };
    const old = v12Drawn('classic-dark', vars);
    const theme = await v13Theme('classic-dark', vars);
    expect(Object.fromEntries(NAMES.map((n) => [n, v13Value(theme, n)]))).toEqual(
      Object.fromEntries(NAMES.map((n) => [n, v12Value(old, n)]))
    );
  });

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: the flat name wins over the nested key when both are set (D540)',
    async (name) => {
      const theme = await v13Theme(name, {
        packetLabelColor: '#654321',
        packetTitleFontSize: 30,
        packet: { labelColor: '#123456', titleFontSize: '20px', endByteColor: '#fedcba' },
      });
      expect(v13Value(theme, 'packetLabelColor')).toBe('#654321');
      expect(v13Value(theme, 'packetTitleFontSize')).toBe(30);
      expect(v13Value(theme, 'packetEndByteColor')).toBe('#fedcba');
    }
  );

  it('classic-dark: a primaryTextColor override moves the inks, as in v12', async () => {
    const vars = { primaryTextColor: '#1d3557' };
    const old = v12Drawn('classic-dark', vars);
    const theme = await v13Theme('classic-dark', vars);
    expect(v12Value(old, 'packetLabelColor')).toBe('#1d3557');
    for (const n of COLOURS) expect(v13Value(theme, n), n).toBe(v12Value(old, n));
  });

  it('forest: a primaryTextColor override leaves the inks black (D541)', async () => {
    const vars = { primaryTextColor: '#1d3557' };
    const old = v12Drawn('forest', vars);
    const theme = await v13Theme('forest', vars);
    expect(v13Value(theme, 'packetLabelColor')).toBe('#000000');
    for (const n of COLOURS) expect(v13Value(theme, n), n).toBe(v12Value(old, n));
  });
});

/**
 * v13's own `default` and `dark` (D909), which v12 has no oracle for: field `i` is "tint and
 * outline" in palette slot `i mod 12`, 1.5 px, and every text is the theme's ink.
 */
describe('packet in the indigo family (D909)', () => {
  const SLOTS = Array.from({ length: 12 }, (_, n) => n);
  const INKS = NAMES.filter((n) => isColour(n) && !n.startsWith('packetBlock'));
  const fills = (t: Theme) => SLOTS.map((n) => hex(t.value(`packetBlockFill${n}`)));
  const strokes = (t: Theme) => SLOTS.map((n) => hex(t.value(`packetBlockStroke${n}`)));

  it('default: the theme’s pale fills under its outline colours, text in textColor', async () => {
    const t = await v13Theme('default');
    expect(t.value('packetSlotColors')).toBe('true');
    expect(fills(t)).toEqual(t.palette('bkgColorArray').map((c) => hex(c)));
    expect(strokes(t)).toEqual(t.palette('borderColorArray').map((c) => hex(c)));
    expect(strokes(t).slice(0, 2)).toEqual(['#e879f9', '#2dd4bf']);
    expect(t.number('packetBlockStrokeWidth')).toBe(1.5);
    expect(INKS).toHaveLength(4);
    for (const n of INKS) expect(t.value(n), n).toBe(t.value('textColor'));
    expect(t.value('textColor')).toBe('#1f2240');
  });

  it('dark: the outline colour mixed 16% into the page, under the same outlines', async () => {
    const t = await v13Theme('dark');
    expect(fills(t).slice(0, 3)).toEqual(['#352442', '#173339', '#382824']);
    expect(strokes(t)).toEqual(t.palette('borderColorArray').map((c) => hex(c)));
    expect(t.number('packetBlockStrokeWidth')).toBe(1.5);
    for (const n of INKS) expect(t.value(n), n).toBe('#e8e9f7');
  });

  it.each(['default', 'dark'])(
    '%s: an author’s block colours and stroke width still win, flat or nested',
    async (name) => {
      const t = await v13Theme(name, {
        packet: { blockFillColor: '#abcdef', blockStrokeWidth: '3' },
        packetBlockStrokeColor: '#123456',
      });
      expect(new Set(fills(t))).toEqual(new Set(['#abcdef']));
      expect(new Set(strokes(t))).toEqual(new Set(['#123456']));
      expect(t.number('packetBlockStrokeWidth')).toBe(3);
    }
  );

  it('every other theme keeps one fill and one stroke for all fields', async () => {
    for (const name of V12_THEME_NAMES)
      expect((await v13Theme(name)).value('packetSlotColors'), name).toBe('false');
  });
});
