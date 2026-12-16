/**
 * ZenUML's theme table (D331, D152): every variable resolves to a valid literal across the
 * built-in themes and synthetic light/dark themes, and text/fill pairs meet WCAG AA contrast.
 */
import {
  THEME_NAMES,
  THEME_VARIABLES,
  composite,
  contrastRatio,
  createTheme,
  loadTheme,
  parseColor,
  type Rgba,
  type ThemeFamily,
  type ThemeSpec,
  type ThemeWarning,
} from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { theme as table } from './table.ts';
import { THEME_VARIABLES as VOCABULARY } from './vocabulary.ts';

const COLOR_VARS = Object.entries(VOCABULARY)
  .filter(([, def]) => def.kind === 'color')
  .map(([name]) => name);

const LENGTH_VARS = Object.entries(VOCABULARY)
  .filter(([, def]) => def.kind === 'length')
  .map(([name]) => name);

const TEXT_ON_FILL: readonly [text: string, fill: string][] = [
  ['zenumlActorTextColor', 'zenumlActorBkg'],
  ['zenumlMessageTextColor', 'zenumlFrameBkg'],
  ['zenumlFragmentTextColor', 'zenumlFragmentBkg'],
  ['zenumlCommentColor', 'zenumlFrameBkg'],
  ['zenumlSequenceColor', 'zenumlFrameBkg'],
  ['zenumlDividerTextColor', 'zenumlDividerBkg'],
];

const specs = await Promise.all(THEME_NAMES.map((name) => loadTheme(name)));
const base = await loadTheme('base');

const twelfth = (family: ThemeFamily, dark: boolean): ThemeSpec => ({
  name: 'twelfth',
  dark,
  family,
  base: dark
    ? {
        ...base.base,
        primaryColor: '#1f2a44',
        secondaryColor: '#3b2f4a',
        tertiaryColor: '#24303a',
        background: '#111418',
        primaryTextColor: '#e8e8e8',
        lineColor: '#9aa4b2',
      }
    : base.base,
  tokens: base.tokens,
});

const SYNTHETIC = (['classic', 'redux', 'indigo', 'neo'] as const).flatMap((family) =>
  [false, true].map((dark) => twelfth(family, dark))
);

const contrast = (fg: Rgba, fill: Rgba, bg: Rgba): number =>
  contrastRatio(fg, fill[3] < 1 ? composite(fill, bg) : fill);

describe('the zenuml theme table', () => {
  it('owns its variables; core does not name them', () => {
    expect(Object.keys(table.vars).sort()).toEqual(Object.keys(VOCABULARY).sort());
    for (const name of Object.keys(VOCABULARY)) {
      expect(THEME_VARIABLES[name], name).toBeUndefined();
    }
  });

  it('inherits the Core palette and geometry from redux in the indigo family', () => {
    expect(table.families?.indigo?.fallback).toBe('redux');
  });

  it('uses the theme actor background and contrasting ink for dark tabs', async () => {
    const dark = createTheme(await loadTheme('dark'), { diagram: table, cssVariables: false });
    const fill = dark.value('zenumlFragmentBkg');
    expect(fill).toBe(dark.value('actorBkg'));
    expect(
      contrastRatio(parseColor(dark.value('zenumlFragmentTextColor'))!, parseColor(fill)!)
    ).toBeGreaterThan(4.5);
  });

  it.each(specs.map((spec) => [spec.name, spec] as const))(
    '%s resolves every variable and meets WCAG AA contrast',
    (_name, spec) => {
      const warnings: ThemeWarning[] = [];
      const t = createTheme(spec, {
        diagram: table,
        cssVariables: false,
        warn: (w) => warnings.push(w),
      });
      expect(warnings).toEqual([]);
      for (const name of COLOR_VARS) {
        const value = t.value(name);
        expect(value, `${spec.name}.${name}`).not.toBe('currentColor');
        expect(parseColor(value), `${spec.name}.${name}=${value}`).toBeDefined();
      }
      for (const name of LENGTH_VARS) {
        expect(Number.isFinite(t.number(name)), `${spec.name}.${name}`).toBe(true);
      }
      const bg = parseColor(t.value('background'))!;
      for (const [text, fill] of TEXT_ON_FILL) {
        const fg = parseColor(t.value(text))!;
        const surface = parseColor(t.value(fill))!;
        expect(
          contrast(fg, surface, bg),
          `${spec.name}: ${text} (${t.value(text)}) on ${fill} (${t.value(fill)})`
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  );

  it.each(
    SYNTHETIC.map((spec) => [`${spec.family}${spec.dark ? ' dark' : ' light'}`, spec] as const)
  )('synthetic twelfth theme (%s) resolves every variable and meets WCAG AA', (_label, spec) => {
    const warnings: ThemeWarning[] = [];
    const t = createTheme(spec, {
      diagram: table,
      cssVariables: false,
      warn: (w) => warnings.push(w),
    });
    expect(warnings).toEqual([]);
    for (const name of COLOR_VARS) {
      const value = t.value(name);
      expect(value, name).not.toBe('currentColor');
      expect(parseColor(value), `${name}=${value}`).toBeDefined();
    }
    for (const name of LENGTH_VARS) {
      expect(Number.isFinite(t.number(name)), name).toBe(true);
    }
    const bg = parseColor(t.value('background'))!;
    for (const [text, fill] of TEXT_ON_FILL) {
      const fg = parseColor(t.value(text))!;
      const surface = parseColor(t.value(fill))!;
      expect(
        contrast(fg, surface, bg),
        `${text} (${t.value(text)}) on ${fill} (${t.value(fill)})`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('applies family geometry tokens and dark overrides by trait', () => {
    const at = (spec: ThemeSpec) => createTheme(spec, { diagram: table, cssVariables: false });

    const classicLight = at(twelfth('classic', false));
    expect([
      classicLight.number('zenumlActorRadius'),
      classicLight.number('zenumlGlyphBand'),
    ]).toEqual([3.5, 24]);

    const classicDark = at(twelfth('classic', true));
    expect(classicDark.value('zenumlFontFamily')).toBe(classicDark.value('fontFamily'));

    const reduxDark = at(twelfth('redux', true));
    expect([reduxDark.number('zenumlActorRadius'), reduxDark.number('zenumlGlyphBand')]).toEqual([
      3.5, 24,
    ]);
    expect(reduxDark.value('zenumlMessageColor')).toBe(reduxDark.value('zenumlMessageTextColor'));

    const neoDark = at(twelfth('neo', true));
    expect([neoDark.number('zenumlActorRadius'), neoDark.number('zenumlGlyphBand')]).toEqual([
      3.5, 24,
    ]);
    expect(neoDark.value('zenumlMessageColor')).toBe(neoDark.value('zenumlMessageTextColor'));
  });
});
