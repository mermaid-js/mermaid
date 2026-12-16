/**
 * #495: venn's colours against what v12 12.2.0 draws, in all eleven themes (D151: v12 is the
 * oracle). v12's renderer reads `getConfig().themeVariables` (`vennRenderer.ts` lines 41-50, 86,
 * 120, 128-129 and 163-164): each drawn set `i` takes the `i % n`th of the `venn1`–`venn8` it
 * finds, else
 * `primaryColor`; its label lightens that colour by 30 when `background` is dark and darkens it
 * otherwise (khroma 2.1.0, the version v12 uses, a direct dev dependency: D863); the title is `vennTitleTextColor`, overlap labels and text nodes
 * `vennSetTextColor`. v13 resolves the same through the plugin's table (`theme/table.ts`) and
 * its paints (`vennPaints`). Colours compare as hex.
 *
 * Every slot that differs is in `DIFFERENCES` with the decision that makes it, and the list has to
 * match the differences found exactly, so none is unlisted and none is stale: D415's classic
 * light approximation (`base` and `forest`: `venn3` only; `neutral`: all eight slots) and D333(a)'s
 * rounding in `default`'s `venn3`.
 *
 * #501: with no theme set, both resolve venn's own default, `venn.theme: redux-color`, and a
 * theme from `initialize()` or the front matter wins over it.
 */
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { createTheme, loadTheme, type ThemeName } from '@mermaid-js/core/theme';
import { venn } from '@mermaid-js/diagram-venn';
import { createMermaid } from 'mermaid';
import { vennPaints } from '@mermaid-js/diagram-venn/testing';
import { hex } from '../hex.ts';
import {
  v12Table,
  varies,
  type V12Table,
  v12Calls,
  type V12Calls,
  V12_THEME_NAMES,
} from '../v12-calls.ts';

/**
 * v12 12.2.0's resolved theme variables (`getConfig().themeVariables`) that this spec reads, per
 * theme, each value with no override and the overrides that change it (D654’s form); printed once
 * from v12 (#1613, D863).
 */
const V12_VARS: V12Table = {
  overrides: [
    '{"venn2":"#123456"}',
    '{"venn1":"#aa0000","venn3":"#0000aa"}',
    '{"primaryColor":"#aa3366","secondaryColor":"#3366aa","tertiaryColor":"#66aa33","background":"#101010"}',
  ],
  themes: {
    'redux-color': {
      venn1: '#E879F9',
      venn2: varies({
        none: '#2DD4BF',
        '{"venn2":"#123456"}': '#123456',
      }),
      venn3: '#FB923C',
      venn4: '#22D3EE',
      venn5: '#4ADE80',
      venn6: '#A78BFA',
      venn7: '#F87171',
      venn8: '#FACC15',
      background: '#ffffff',
      vennTitleTextColor: '#000000',
      vennSetTextColor: '#28253D',
      borderColorArray: [
        '#E879F9',
        '#2DD4BF',
        '#FB923C',
        '#22D3EE',
        '#4ADE80',
        '#A78BFA',
        '#F87171',
        '#FACC15',
        '#818CF8',
        '#A3E635 ',
        '#38BDF8',
        '#FB7185',
      ],
    },
    redux: {
      venn1: varies({
        none: undefined,
        '{"venn1":"#aa0000","venn3":"#0000aa"}': '#aa0000',
      }),
      venn2: varies({
        none: undefined,
        '{"venn2":"#123456"}': '#123456',
      }),
      venn3: varies({
        none: undefined,
        '{"venn1":"#aa0000","venn3":"#0000aa"}': '#0000aa',
      }),
      venn4: undefined,
      venn5: undefined,
      venn6: undefined,
      venn7: undefined,
      venn8: undefined,
      background: '#ffffff',
      vennTitleTextColor: '#000000',
      vennSetTextColor: '#28253D',
      primaryColor: '#cccccc',
    },
    'redux-dark': {
      venn1: varies({
        none: undefined,
        '{"venn1":"#aa0000","venn3":"#0000aa"}': '#aa0000',
      }),
      venn2: varies({
        none: undefined,
        '{"venn2":"#123456"}': '#123456',
      }),
      venn3: varies({
        none: undefined,
        '{"venn1":"#aa0000","venn3":"#0000aa"}': '#0000aa',
      }),
      venn4: undefined,
      venn5: undefined,
      venn6: undefined,
      venn7: undefined,
      venn8: undefined,
      background: '#333',
      vennTitleTextColor: 'rgb(222.9999999999, 223.6666666666, 223.9999999999)',
      vennSetTextColor: '#ccc',
      primaryColor: '#1f2020',
    },
    'redux-dark-color': {
      venn1: '#E879F9',
      venn2: varies({
        none: '#2DD4BF',
        '{"venn2":"#123456"}': '#123456',
      }),
      venn3: '#FB923C',
      venn4: '#22D3EE',
      venn5: '#4ADE80',
      venn6: '#A78BFA',
      venn7: '#F87171',
      venn8: '#FACC15',
      background: '#333',
      vennTitleTextColor: 'rgb(222.9999999999, 223.6666666666, 223.9999999999)',
      vennSetTextColor: '#ccc',
      borderColorArray: [
        '#E879F9',
        '#2DD4BF',
        '#FB923C',
        '#22D3EE',
        '#4ADE80',
        '#A78BFA',
        '#F87171',
        '#FACC15',
        '#818CF8',
        '#A3E635 ',
        '#38BDF8',
        '#FB7185',
      ],
    },
    default: {
      venn1: 'hsl(240, 100%, 66.2745098039%)',
      venn2: varies({
        none: 'hsl(60, 100%, 63.5294117647%)',
        '{"venn2":"#123456"}': '#123456',
      }),
      venn3: 'hsl(80, 100%, 56.2745098039%)',
      venn4: 'hsl(300, 100%, 66.2745098039%)',
      venn5: 'hsl(180, 100%, 66.2745098039%)',
      venn6: 'hsl(120, 100%, 63.5294117647%)',
      venn7: 'hsl(0, 100%, 66.2745098039%)',
      venn8: 'hsl(180, 100%, 63.5294117647%)',
      background: 'white',
      vennTitleTextColor: '#333',
      vennSetTextColor: '#333',
    },
    dark: {
      venn1: 'hsl(180, 1.5873015873%, 42.3529411765%)',
      venn2: varies({
        none: 'hsl(0, 100%, 32.1568627451%)',
        '{"venn2":"#123456"}': '#123456',
      }),
      venn3: 'hsl(321.6393442623, 65.5913978495%, 48.2352941176%)',
      venn4: 'hsl(194.4, 16.5562913907%, 59.6078431373%)',
      venn5: 'hsl(23.0769230769, 49.0566037736%, 50.7843137255%)',
      venn6: 'hsl(0, 83.3333333333%, 53.5294117647%)',
      venn7: 'hsl(289.1666666667, 100%, 44.1176470588%)',
      venn8: 'hsl(35.1315789474, 98.7012987013%, 60.1960784314%)',
      background: '#333',
      vennTitleTextColor: '#F9FFFE',
      vennSetTextColor: '#ccc',
    },
    forest: {
      venn1: 'hsl(78.1578947368, 58.4615384615%, 44.5098039216%)',
      venn2: varies({
        none: 'hsl(98.961038961, 100%, 54.9019607843%)',
        '{"venn2":"#123456"}': '#123456',
      }),
      venn3: 'hsl(78.1578947368, 58.4615384615%, 54.5098039216%)',
      venn4: 'hsl(138.1578947368, 58.4615384615%, 44.5098039216%)',
      venn5: 'hsl(18.1578947368, 58.4615384615%, 44.5098039216%)',
      venn6: 'hsl(158.961038961, 100%, 54.9019607843%)',
      venn7: 'hsl(198.1578947368, 58.4615384615%, 44.5098039216%)',
      venn8: 'hsl(218.961038961, 100%, 54.9019607843%)',
      background: 'white',
      vennTitleTextColor: '#333',
      vennSetTextColor: '#000000',
    },
    neutral: {
      venn1: '#555',
      venn2: varies({
        none: '#F4F4F4',
        '{"venn2":"#123456"}': '#123456',
      }),
      venn3: '#555',
      venn4: '#BBB',
      venn5: '#777',
      venn6: '#999',
      venn7: '#DDD',
      venn8: '#FFF',
      background: '#ffffff',
      vennTitleTextColor: '#333',
      vennSetTextColor: '#000000',
    },
    base: {
      venn1: varies({
        none: 'hsl(40.5882352941, 100%, 63.3333333333%)',
        '{"primaryColor":"#aa3366","secondaryColor":"#3366aa","tertiaryColor":"#66aa33","background":"#101010"}':
          'hsl(334.2857142857, 53.8461538462%, 13.3333333333%)',
      }),
      venn2: varies({
        none: 'hsl(-79.4117647059, 100%, 63.3333333333%)',
        '{"venn2":"#123456"}': '#123456',
        '{"primaryColor":"#aa3366","secondaryColor":"#3366aa","tertiaryColor":"#66aa33","background":"#101010"}':
          'hsl(214.2857142857, 53.8461538462%, 13.3333333333%)',
      }),
      venn3: varies({
        none: 'hsl(220.5882352941, 100%, 68.3333333333%)',
        '{"primaryColor":"#aa3366","secondaryColor":"#3366aa","tertiaryColor":"#66aa33","background":"#101010"}':
          'hsl(94.2857142857, 53.8461538462%, 13.3333333333%)',
      }),
      venn4: varies({
        none: 'hsl(100.5882352941, 100%, 63.3333333333%)',
        '{"primaryColor":"#aa3366","secondaryColor":"#3366aa","tertiaryColor":"#66aa33","background":"#101010"}':
          'hsl(34.2857142857, 53.8461538462%, 13.3333333333%)',
      }),
      venn5: varies({
        none: 'hsl(-19.4117647059, 100%, 63.3333333333%)',
        '{"primaryColor":"#aa3366","secondaryColor":"#3366aa","tertiaryColor":"#66aa33","background":"#101010"}':
          'hsl(274.2857142857, 53.8461538462%, 13.3333333333%)',
      }),
      venn6: varies({
        none: 'hsl(-19.4117647059, 100%, 63.3333333333%)',
        '{"primaryColor":"#aa3366","secondaryColor":"#3366aa","tertiaryColor":"#66aa33","background":"#101010"}':
          'hsl(274.2857142857, 53.8461538462%, 13.3333333333%)',
      }),
      venn7: varies({
        none: 'hsl(160.5882352941, 100%, 63.3333333333%)',
        '{"primaryColor":"#aa3366","secondaryColor":"#3366aa","tertiaryColor":"#66aa33","background":"#101010"}':
          'hsl(94.2857142857, 53.8461538462%, 13.3333333333%)',
      }),
      venn8: varies({
        none: 'hsl(40.5882352941, 100%, 63.3333333333%)',
        '{"primaryColor":"#aa3366","secondaryColor":"#3366aa","tertiaryColor":"#66aa33","background":"#101010"}':
          'hsl(334.2857142857, 53.8461538462%, 13.3333333333%)',
      }),
      background: varies({
        none: '#f4f4f4',
        '{"primaryColor":"#aa3366","secondaryColor":"#3366aa","tertiaryColor":"#66aa33","background":"#101010"}':
          '#101010',
      }),
      vennTitleTextColor: varies({
        none: 'rgb(8.5000000002, 5.7500000001, 0)',
        '{"primaryColor":"#aa3366","secondaryColor":"#3366aa","tertiaryColor":"#66aa33","background":"#101010"}':
          '#9955cc',
      }),
      vennSetTextColor: '#333',
    },
    neo: {
      venn1: varies({
        none: undefined,
        '{"venn1":"#aa0000","venn3":"#0000aa"}': '#aa0000',
      }),
      venn2: varies({
        none: undefined,
        '{"venn2":"#123456"}': '#123456',
      }),
      venn3: varies({
        none: undefined,
        '{"venn1":"#aa0000","venn3":"#0000aa"}': '#0000aa',
      }),
      venn4: undefined,
      venn5: undefined,
      venn6: undefined,
      venn7: undefined,
      venn8: undefined,
      background: '#ffffff',
      vennTitleTextColor: '#000000',
      vennSetTextColor: '#333',
      primaryColor: '#cccccc',
    },
    'neo-dark': {
      venn1: varies({
        none: undefined,
        '{"venn1":"#aa0000","venn3":"#0000aa"}': '#aa0000',
      }),
      venn2: varies({
        none: undefined,
        '{"venn2":"#123456"}': '#123456',
      }),
      venn3: varies({
        none: undefined,
        '{"venn1":"#aa0000","venn3":"#0000aa"}': '#0000aa',
      }),
      venn4: undefined,
      venn5: undefined,
      venn6: undefined,
      venn7: undefined,
      venn8: undefined,
      background: '#333',
      vennTitleTextColor: 'rgb(222.9999999999, 223.6666666666, 223.9999999999)',
      vennSetTextColor: '#ccc',
      primaryColor: '#1f2020',
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

/**
 * The theme v12 12.2.0 resolves for a venn diagram, by source and `initialize()` config, by call;
 * printed once from v12 (#1613, D863).
 */
const V12_THEME: V12Calls<string | undefined> = {
  'venn-beta\n  set A\n  set B\n': 'redux-color',
  '["venn-beta\\n  set A\\n  set B\\n",{"theme":"dark"}]': 'dark',
  '---\nconfig:\n  theme: forest\n---\nvenn-beta\n  set A\n  set B\n': 'forest',
  '["---\\nconfig:\\n  theme: neutral\\n---\\nvenn-beta\\n  set A\\n  set B\\n",{"theme":"dark"}]':
    'neutral',
};

const v12Theme = v12Calls('v12Theme', V12_THEME);

/** khroma, loaded with `require`: its type declarations re-export without file extensions. */
const require = createRequire(import.meta.url);
const khroma = require('khroma') as {
  isDark(c: string): boolean;
  lighten(c: string, n: number): string;
  darken(c: string, n: number): string;
};

const SLOTS = 8;
/** Set indexes 0–9: the eight slots and two past them, where v12 starts again at `venn1`. */
const INDEXES = Array.from({ length: SLOTS + 2 }, (_, i) => i);

/** What v12 draws: each set's circle and label colour, the title and the set ink. */
function v12Drawn(vars: Record<string, unknown>): Record<string, string | undefined> {
  const slots = Array.from({ length: SLOTS }, (_, i) => vars[`venn${i + 1}`] as string).filter(
    Boolean
  );
  const dark = khroma.isDark((vars.background as string) || '#f4f4f4');
  const out: Record<string, string | undefined> = {
    vennTitleTextColor: hex(vars.vennTitleTextColor || vars.titleColor),
    vennSetTextColor: hex(vars.vennSetTextColor),
  };
  for (const i of INDEXES) {
    const base = (slots.length > 0 ? slots[i % slots.length] : undefined) || vars.primaryColor;
    out[`circle${i}`] = hex(base);
    out[`label${i}`] = hex(
      dark ? khroma.lighten(base as string, 30) : khroma.darken(base as string, 30)
    );
  }
  return out;
}

/** What v13 draws, read as v12's above. */
async function v13Drawn(
  name: string,
  themeVariables?: Readonly<Record<string, unknown>>
): Promise<Record<string, string | undefined>> {
  const theme = createTheme(await loadTheme(name as ThemeName), {
    diagram: venn.theme,
    cssVariables: false,
    ...(themeVariables ? { themeVariables } : {}),
  });
  const ctx = {
    config: { themeVariables: themeVariables ?? {} },
    theme,
    idPrefix: 'v',
    version: 'test',
    warn: () => undefined,
  } as unknown as Parameters<typeof vennPaints>[0];
  const paints = vennPaints(ctx);
  const out: Record<string, string | undefined> = {
    vennTitleTextColor: hex(theme.value('vennTitleTextColor')),
    vennSetTextColor: hex(theme.value('vennSetTextColor')),
  };
  for (const i of INDEXES) {
    // The drawn set at index `i`, unstyled.
    const c = paints.circle(undefined, i);
    out[`circle${i}`] = hex(c.fill);
    out[`label${i}`] = hex(c.label);
  }
  return out;
}

const D415 =
  'D415: classic light themes take default’s formula; v12 base and forest darken venn3 by 30, not 40';
const D415_NEUTRAL =
  'D415: classic light themes take default’s formula; v12 neutral read its cScale greys';
const D333A =
  'D333(a): v12 darkened its unrounded HSL tertiaryColor; v13 the hex one (#b9ff20 against #b5ff20)';
/** The slot-derived keys of set index `i` (its circle and label). */
const ofSlot = (theme: string, slot: number, why: string): [string, string][] =>
  INDEXES.flatMap((i): [string, string][] =>
    i % SLOTS === slot
      ? [
          [`${theme}/circle${i}`, why],
          [`${theme}/label${i}`, why],
        ]
      : []
  );

/** `theme/key` → the decision that makes v13 draw it differently from v12. */
const DIFFERENCES: Readonly<Record<string, string>> = Object.fromEntries([
  ...ofSlot('base', 2, D415),
  ...ofSlot('forest', 2, D415),
  ...Array.from({ length: SLOTS }, (_, s) => ofSlot('neutral', s, D415_NEUTRAL)).flat(),
  ...ofSlot('classic', 2, D333A),
]);

describe('venn colours against v12 12.2.0 (#495, D415)', () => {
  it('differs from what v12 draws only where D415 says so', async () => {
    const found: string[] = [];
    const detail: string[] = [];
    for (const name of V12_THEME_NAMES) {
      const old = v12Drawn(v12Vars(name));
      const now = await v13Drawn(name);
      for (const key of Object.keys(old))
        if (now[key] !== old[key]) {
          found.push(`${name}/${key}`);
          if (!(`${name}/${key}` in DIFFERENCES))
            detail.push(`${name}/${key}: ${now[key]} vs ${old[key]}`);
        }
    }
    expect(detail).toEqual([]);
    expect(found.sort()).toEqual(Object.keys(DIFFERENCES).sort());
  });

  it('v12 gives eight slots to seven themes and none to redux, redux-dark, neo and neo-dark', () => {
    const none = ['neo', 'neo-dark', 'redux', 'redux-dark'];
    for (const name of V12_THEME_NAMES) {
      const vars = v12Vars(name);
      const slots = Array.from({ length: SLOTS }, (_, i) => vars[`venn${i + 1}`]).filter(Boolean);
      expect(slots.length, name).toBe(none.includes(name) ? 0 : SLOTS);
    }
  });

  // vennPalette.spec.ts: redux-color and redux-dark-color take their categorical palette.
  it.each([['redux-color'], ['redux-dark-color']])(
    '%s: the circles take borderColorArray, eight distinct colours',
    async (name) => {
      const palette = (v12Vars(name).borderColorArray as string[]).map(hex);
      const now = await v13Drawn(name);
      const circles = INDEXES.slice(0, SLOTS).map((i) => now[`circle${i}`]);
      expect(circles).toEqual(palette.slice(0, SLOTS));
      expect(new Set(circles).size).toBe(SLOTS);
    }
  );

  // vennPalette.spec.ts: the four themes without a palette draw one flat colour.
  it.each([['neo'], ['neo-dark'], ['redux'], ['redux-dark']])(
    '%s: every circle is primaryColor',
    async (name) => {
      const now = await v13Drawn(name);
      const circles = new Set(INDEXES.map((i) => now[`circle${i}`]));
      expect([...circles]).toEqual([hex(v12Vars(name).primaryColor)]);
    }
  );

  const FLAT = ['neo', 'neo-dark', 'redux', 'redux-dark'];
  const SLOTTED = V12_THEME_NAMES.filter((n) => !FLAT.includes(n));

  // An author's `venn<k>` wins over the theme's formula and over a palette, as in v12.
  it.each(SLOTTED.map((n) => [n]))(
    '%s: an author’s venn2 recolours slot 1, as in v12',
    async (name) => {
      const author = { venn2: '#123456' };
      const old = v12Drawn(v12Vars(name, author));
      const now = await v13Drawn(name, author);
      const keys = ['circle0', 'label0', 'circle1', 'label1', 'circle9', 'label9'].filter(
        (k) => !(`${name}/${k}` in DIFFERENCES)
      );
      expect(now.circle1).toBe('#123456');
      expect(Object.fromEntries(keys.map((k) => [k, now[k]]))).toEqual(
        Object.fromEntries(keys.map((k) => [k, old[k]]))
      );
    }
  );

  // v12 cycles the `venn*` it finds (`themeColors[i % n]`), so in the four themes that define
  // none an author's lone `venn2` colours every circle, and `venn1` with `venn3` alternate.
  it.each(
    FLAT.flatMap((n) => [
      [n, { venn2: '#123456' }],
      [n, { venn1: '#aa0000', venn3: '#0000aa' }],
    ])
  )('%s %o: the circles cycle the written slots, as in v12', async (name, author) => {
    const old = v12Drawn(v12Vars(name, author));
    const now = await v13Drawn(name, author);
    const keys = Object.keys(old).filter((k) => !(`${name}/${k}` in DIFFERENCES));
    expect(Object.fromEntries(keys.map((k) => [k, now[k]]))).toEqual(
      Object.fromEntries(keys.map((k) => [k, old[k]]))
    );
    const circles = INDEXES.slice(0, 4).map((i) => now[`circle${i}`]);
    expect(circles).toEqual(
      'venn2' in author ? Array(4).fill('#123456') : ['#aa0000', '#0000aa', '#aa0000', '#0000aa']
    );
  });

  // v12 base derives every slot from the author's base colours; the label ink follows an
  // author's dark background.
  it('base: an author’s base colours and background move the slots and inks as in v12', async () => {
    // tertiaryColor too: v12 base derives it from primaryColor, v13 base keeps its own.
    const author = {
      primaryColor: '#aa3366',
      secondaryColor: '#3366aa',
      tertiaryColor: '#66aa33',
      background: '#101010',
    };
    const old = v12Drawn(v12Vars('base', author));
    const now = await v13Drawn('base', author);
    const keys = Object.keys(old).filter((k) => !(`base/${k}` in DIFFERENCES));
    expect(keys.length).toBeGreaterThan(15);
    expect(Object.fromEntries(keys.map((k) => [k, now[k]]))).toEqual(
      Object.fromEntries(keys.map((k) => [k, old[k]]))
    );
    expect(now.label0).toBe(hex(khroma.lighten(v12Vars('base', author).venn1 as string, 30)));
  });

  it('an author’s borderColorArray turns the palette on in any theme (spec #429 “palette on”)', async () => {
    const now = await v13Drawn('classic', { borderColorArray: ['#ff0000', '#00ff00', '#0000ff'] });
    expect(INDEXES.map((i) => now[`circle${i}`])).toEqual([
      '#ff0000',
      '#00ff00',
      '#0000ff',
      '#ff0000',
      '#00ff00',
      '#0000ff',
      '#ff0000',
      '#00ff00',
      '#ff0000',
      '#00ff00',
    ]);
  });

  // #501: v12's venn.theme default, `redux-color`. v13's is the new `default` (D909), as its
  // global default is, so the global default that would win without venn's own is checked in
  // `gen-config/venn-padding.spec.ts`. Each case's `v12` is the config v12 was called with and
  // `expected` the theme v12 resolved, both under v12's names; v13 takes the same config and must
  // draw the same theme, each under the name v13 gives it.
  it('takes venn.theme (default, D909) when no theme is set; initialize() and the text win', async () => {
    const V13: Readonly<Record<string, ThemeName>> = {
      // D909: where v12 resolved its venn.theme default, v13 resolves its own.
      'redux-color': 'default',
      dark: 'classic-dark',
      forest: 'forest',
      neutral: 'neutral',
    };
    const SOURCE = 'venn-beta\n  set A\n  set B\n';
    const FRONT = (theme: string) => `---\nconfig:\n  theme: ${theme}\n---\n`;
    /** The first circle's fill v13 draws for `text` under `initialize(config)`. */
    const v13Fill = async (text: string, config: object = {}): Promise<string | undefined> => {
      const m = createMermaid();
      m.initialize(config);
      const svg = (await m.render('v', text)).svg;
      return /venn-set-0"[^>]*><path [^>]*fill="([^"]*)"/.exec(svg)?.[1];
    };
    const cases: { name: string; text: string; v12: { theme?: string }; expected: string }[] = [
      { name: 'no theme', text: SOURCE, v12: {}, expected: 'redux-color' },
      { name: 'initialize', text: SOURCE, v12: { theme: 'dark' }, expected: 'dark' },
      { name: 'front matter', text: FRONT('forest') + SOURCE, v12: {}, expected: 'forest' },
      {
        name: 'front matter over initialize',
        text: FRONT('neutral') + SOURCE,
        v12: { theme: 'dark' },
        expected: 'neutral',
      },
    ];
    for (const { name, text, v12, expected } of cases) {
      expect(v12Theme(text, v12), name).toBe(expected);
      const config = v12.theme === undefined ? {} : { theme: V13[v12.theme] };
      expect(await v13Fill(text, config), name).toBe(
        await v13Fill(SOURCE, { theme: V13[expected] })
      );
    }
    // The new default keeps redux-color's palette, so the first circle is the colour v12 drew.
    expect(await v13Fill(SOURCE)).toBe(hex(v12Vars('redux-color').venn1));
  });
});
