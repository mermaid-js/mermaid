import { describe, expect, it } from 'vitest';
import { createTheme, loadTheme } from './index.ts';

const base = await loadTheme('base');

describe('diagram plugin rule tables (DESIGN §12.1)', () => {
  it('adds derived variables a plugin reads, overridable like the built-in ones', () => {
    const rules = { slice1: 'lighten(primaryColor, 20%)', slice2: 'alpha(slice1, 50%)' };
    const t = createTheme(base, { rules });
    t.color('slice2');
    expect(t.rootStyle()).toEqual({
      '--_slice2': 'var(--mermaid-slice2,color-mix(in srgb,var(--_slice1) 50%,transparent))',
      '--_slice1': 'var(--mermaid-slice1,color-mix(in srgb,var(--_p) 80%,white))',
      '--_p': 'var(--mermaid-primaryColor,#fff4dd)',
    });
    const lit = createTheme(base, {
      rules,
      cssVariables: false,
      themeVariables: { slice1: '#000' },
    });
    expect(lit.color('slice2')).toBe('#00000080');
  });

  it('computes invert and contrast when the theme is built', () => {
    const rules = { a: 'invert(background)', b: 'contrast(#000080, primaryTextColor, white)' };
    const t = createTheme(base, { rules, cssVariables: false });
    expect(t.color('a')).toBe('#0b0b0b');
    expect(t.color('b')).toBe('white');
  });

  it('writes invert and contrast as CSS that follows the variable they derive from (R-THEME-4)', () => {
    const rules = { a: 'invert(primaryColor)', b: 'contrast(primaryColor, #333333, white)' };
    const t = createTheme(base, { rules });
    t.color('a');
    t.color('b');
    const root = t.rootStyle();
    expect(root['--_a']).toBe(
      'var(--mermaid-a,color(from var(--_p) srgb calc(1 - r) calc(1 - g) calc(1 - b) / alpha))'
    );
    expect(root['--_b']).toMatch(
      /^var\(--mermaid-b,color\(from color\(from var\(--_p\) srgb-linear /
    );
    expect(root['--_p']).toBe('var(--mermaid-primaryColor,#fff4dd)');
  });

  it('composes nested contrast() rules live over their background in CSS (#1360)', async () => {
    const dark = await loadTheme('dark');
    const rules = {
      // D713 pattern: nested in b on the same background.
      tag: 'contrast(background, textColor, contrast(background, #000000, #ffffff))',
      // Indirect nesting through another variable (diagram-json pattern).
      inner: 'contrast(background, #000000, #ffffff)',
      indirect: 'contrast(background, textColor, inner)',
      // Nested in a on the same background (diagram-er pattern).
      row: 'contrast(primaryColor, contrast(primaryColor, #ffcc00, textColor), background)',
      // Five-piece partition (srgb-linear path): mid-gray outer over mid-contrast inner.
      deep: 'contrast(background, #777777, contrast(background, #cccccc, contrast(background, #333333, contrast(background, #000000, #ffffff))))',
      // Cross-background nesting: inner depends on a second live variable.
      cross: 'contrast(primaryColor, #cccccc, contrast(secondaryColor, #000000, #ffffff))',
    };
    const t = createTheme(dark, { rules });
    for (const k of Object.keys(rules)) t.color(k);
    const root = t.rootStyle();
    // Both direct and indirect nesting produce the same 3-piece live rule (#ccc, #fff, #000)
    // instead of freezing the inner build-time pick (#fff).
    expect(root['--_tag']).toMatch(
      /^var\(--mermaid-tag,color\(from color\(from var\(--_bg\) srgb-linear clamp\(/
    );
    expect(root['--_indirect']).toBe(
      root['--_tag']!.replace('--mermaid-tag,', '--mermaid-indirect,')
    );
    // The 3 pieces have two step thresholds (0.095295 and 0.175), so `g` is active (not `0`).
    expect(root['--_tag']).toContain('0.175');
    expect(root['--_tag']).toContain('*g');
    // Nested in `a` stays on var(--_p).
    expect(root['--_row']).toMatch(
      /^var\(--mermaid-row,color\(from color\(from var\(--_p\) srgb-linear /
    );
    // 5+ pieces use the srgb-linear luminance path without a channel-count cap.
    expect(root['--_deep']).toContain('srgb-linear');
    // Cross-background nesting mixes both live backgrounds and declares both in rootStyle().
    expect(root['--_cross']).toContain('color-mix(in srgb-linear,');
    expect(root['--_cross']).toContain('var(--_p)');
    expect(root['--_cross']).toContain('var(--_s)');
    expect(root['--_s']).toBeDefined();

    // Forest has textColor = #000000; nested contrast still flips to #ffffff on dark backgrounds
    // instead of collapsing to literal #000000.
    const forest = await loadTheme('forest');
    const tf = createTheme(forest, { rules: { tag: rules.tag } });
    tf.color('tag');
    expect(tf.rootStyle()['--_tag']).toMatch(
      /^var\(--mermaid-tag,color\(from color\(from var\(--_bg\) srgb-linear /
    );
  });

  it('lightenHsl and darkenHsl move HSL lightness as khroma does, in JS and CSS (D117)', () => {
    const rules = { a: 'lightenHsl(primaryColor, 5%)', b: 'darkenHsl(#1f2020, 10%)' };
    const lit = createTheme(base, { rules, cssVariables: false });
    // v12 theme-base: khroma lighten('#fff4dd', 5) = hsl(40.588…, 100%, 98.333…%).
    expect(lit.color('a')).toBe('#fffcf6');
    expect(lit.color('b')).toBe('#060606');
    expect(
      createTheme(base, { rules: { c: 'lightenHsl(#3366cc, 100%)' }, cssVariables: false }).color(
        'c'
      )
    ).toBe('#ffffff');
    const t = createTheme(base, { rules });
    t.color('a');
    t.color('b');
    expect(t.rootStyle()['--_a']).toBe(
      'var(--mermaid-a,hsl(from var(--_p) h s clamp(0, l + 5, 100) / alpha))'
    );
    expect(t.rootStyle()['--_b']).toBe(
      'var(--mermaid-b,hsl(from #1f2020 h s clamp(0, l - 10, 100) / alpha))'
    );
  });

  it('adjust offsets each RGB channel as khroma does, clamped to 0–255, in JS and CSS (D232)', () => {
    const lit = (rule: string) =>
      createTheme(base, { rules: { x: rule }, cssVariables: false }).color('x');
    // v12 theme-base quadrant2Fill: khroma adjust('#fff4dd', { r: 5, g: 5, b: 5 }).
    expect(lit('adjust(primaryColor, 5, 5, 5)')).toBe('#fff9e2');
    expect(lit('adjust(#ececff, -15, -15, -15)')).toBe('#ddddf0');
    expect(lit('adjust(#336699, 10, -20, 0)')).toBe('#3d5299');
    expect(lit('adjust(#0a0a0a, -20, 255, 2.5)')).toBe('#00ff0d');
    expect(lit('adjust(#11223380, 1, 1, 1)')).toBe('#12233480');
    const t = createTheme(base, { rules: { a: 'adjust(primaryColor, 5, -10, 0)' } });
    t.color('a');
    expect(t.rootStyle()['--_a']).toBe(
      'var(--mermaid-a,rgb(from var(--_p) clamp(0, r + 5, 255) clamp(0, g - 10, 255) clamp(0, b + 0, 255) / alpha))'
    );
  });

  it('adjustHue turns the HSL hue as khroma does, in JS and CSS (D258)', () => {
    const rules = { a: 'adjustHue(#ff0000, 120)', b: 'adjustHue(primaryColor, -120)' };
    const lit = createTheme(base, { rules, cssVariables: false });
    expect(lit.color('a')).toBe('#00ff00');
    // v12 theme-base: secondaryColor is adjust(primaryColor, { h: -120 }), #f4ddff.
    expect(lit.color('b')).toBe('#f4ddff');
    const t = createTheme(base, { rules });
    t.color('b');
    expect(t.rootStyle()['--_b']).toBe(
      'var(--mermaid-b,hsl(from var(--_p) calc(h - 120) s l / alpha))'
    );
  });

  it('HSL steps keep the hue through white, as v12 does with its hsl() strings (D258)', () => {
    const rules = { a: 'darkenHsl(lightenHsl(#ff0000, 100%), 50%)' };
    expect(createTheme(base, { rules, cssVariables: false }).color('a')).toBe('#ff0000');
  });

  it("ifSet takes the author's value, else its fallback, in JS and CSS (D258)", () => {
    const rules = { a: 'ifSet(secondaryColor, #000000)' };
    expect(createTheme(base, { rules, cssVariables: false }).color('a')).toBe('#000000');
    const set = { secondaryColor: '#123456' };
    expect(createTheme(base, { rules, cssVariables: false, themeVariables: set }).color('a')).toBe(
      '#123456'
    );
    const t = createTheme(base, { rules });
    t.color('a');
    expect(t.rootStyle()['--_a']).toBe('var(--mermaid-a,var(--mermaid-secondaryColor,#000000))');
  });

  it('rejects malformed rules and cycles', () => {
    const bad = (rule: string) => () =>
      createTheme(base, { rules: { x: rule }, cssVariables: false }).color('x');
    expect(bad('mix(primaryColor, black)')).toThrow(/mix takes 3 arguments/);
    expect(bad('blend(primaryColor)')).toThrow(/unknown function blend/);
    expect(bad('mix(primaryColor, black, 15%) junk')).toThrow(/unexpected text/);
    expect(bad('url(javascript:x)')).toThrow(SyntaxError);
    expect(bad('notAColourOrVariable')).toThrow(/Unknown colour/);
    expect(bad('adjust(primaryColor, 5, 5)')).toThrow(/adjust takes 4 arguments/);
    expect(bad('adjust(primaryColor, 5%, 5, 5)')).toThrow(/adjust needs a number/);
    expect(bad('adjust(primaryColor, 256, 0, 0)')).toThrow(/adjust needs a number/);
    expect(bad('lighten(primaryColor, 5)')).toThrow(/lighten needs a percentage/);
    expect(bad('5')).toThrow(SyntaxError);
    expect(bad('adjustHue(primaryColor, 400)')).toThrow(/degrees/);
    expect(bad('adjustHue(primaryColor, 30%)')).toThrow(/degrees/);
    expect(bad('invert(30)')).toThrow(/plain number/);
    expect(bad('ifSet(#ffffff, black)')).toThrow(/ifSet needs/);
    expect(() =>
      createTheme(base, { rules: { x: 'y', y: 'x' }, cssVariables: false }).color('x')
    ).toThrow(/cycle/);
  });

  it('refuses names that are not theme variables', () => {
    expect(() => createTheme(base).color('nope')).toThrow(TypeError);
    expect(() => createTheme(base).color('strokeWidth')).toThrow(/not a colour/);
  });
});
