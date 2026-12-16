import { describe, expect, it } from 'vitest';
import { assertInert, checkStyle, streamWriter, styleText } from '../svg/index.ts';
import {
  createTheme,
  loadTheme,
  type DiagramThemeTable,
  type ThemeName,
  type ThemeWarning,
} from './index.ts';

const base = await loadTheme('base');

describe('createTheme: CSS variables (R-THEME-2, -4)', () => {
  it('references base variables through an alias with the theme value as fallback', () => {
    const t = createTheme(base);
    expect(t.color('primaryColor')).toBe('var(--_p)');
    expect(t.rootStyle()).toEqual({ '--_p': 'var(--mermaid-primaryColor,#fff4dd)' });
  });

  it('derives in CSS from the base aliases, writing only the aliases used', () => {
    const t = createTheme(base);
    t.color('nodeBorder');
    expect(t.rootStyle()).toEqual({
      '--_nb': 'var(--mermaid-nodeBorder,var(--_pb))',
      '--_pb': 'var(--mermaid-primaryBorderColor,color-mix(in srgb,var(--_p) 85%,black))',
      '--_p': 'var(--mermaid-primaryColor,#fff4dd)',
    });
  });

  it('uses an explicit themeVariables value as the literal fallback; the CSS var still wins', () => {
    const t = createTheme(base, { themeVariables: { primaryBorderColor: '#ff0000' } });
    t.color('nodeBorder');
    expect(t.rootStyle()['--_pb']).toBe('var(--mermaid-primaryBorderColor,#ff0000)');
    expect(t.rootStyle()['--_p']).toBeUndefined();
  });

  it('tracks a derived author colour even when the author chose the default explicitly (D931)', () => {
    const defaults = createTheme(base);
    const theme = createTheme(base, {
      themeVariables: { primaryColor: defaults.value('primaryColor') },
    });
    expect(defaults.authorColor('nodeBorder')).toBeUndefined();
    expect(theme.authorColor('nodeBorder')).toBe(defaults.value('nodeBorder'));
    expect(theme.authorColor('primaryColor')).toBe(defaults.value('primaryColor'));
    expect(theme.authorColor('background')).toBeUndefined();
  });

  it('re-derives from an overridden base variable', () => {
    const t = createTheme(base, {
      themeVariables: { primaryColor: '#ffffff' },
      cssVariables: false,
    });
    // color-mix(in srgb, #fff 85%, black) = rgb(216.75 …), written #d9d9d9
    expect(t.color('nodeBorder')).toBe('#d9d9d9');
    expect(t.color('mainBkg')).toBe('#ffffff');
  });

  it('checks a theme font like the same font-family declaration', () => {
    const fallback = createTheme(base, { cssVariables: false }).font();
    for (const given of [
      '  "Open Sans", serif !IMPORTANT ',
      '游ゴシック, sans-serif',
      'A'.repeat(200),
      'A'.repeat(201),
      'x; color:red',
      'url(example)',
      'x\u0000y',
      '!important',
    ]) {
      const expected = checkStyle(['font-family:' + given]).text['font-family'];
      const warnings: ThemeWarning[] = [];
      const theme = createTheme(base, {
        cssVariables: false,
        themeVariables: { fontFamily: given },
        warn: (warning) => warnings.push(warning),
      });
      expect(theme.font(), given).toBe(expected ?? fallback);
      expect(
        warnings.map((w) => w.code),
        given
      ).toEqual(expected ? [] : ['THEME_VARIABLE_DROPPED']);
    }
  });

  it('drops unsafe theme variables with a warning and ignores unknown ones', () => {
    const warnings: ThemeWarning[] = [];
    const t = createTheme(base, {
      themeVariables: {
        primaryColor: 'url(javascript:alert(1))',
        lineColor: 'red;}svg{fill:red',
        notAThemeVariable: '#123456',
        fontFamily: 'x</style><script>',
      },
      cssVariables: false,
      warn: (w) => warnings.push(w),
    });
    expect(t.color('primaryColor')).toBe('#fff4dd');
    expect(t.color('lineColor')).toBe('#0b0b0b');
    expect(warnings.map((w) => w.code)).toEqual([
      'THEME_VARIABLE_DROPPED',
      'THEME_VARIABLE_DROPPED',
      'THEME_VARIABLE_DROPPED',
    ]);
  });

  it('drops a misspelt colour with a warning and keeps the theme value (D690)', () => {
    for (const given of ['redd', '#12345', 'red blue', 'calculated']) {
      const warnings: ThemeWarning[] = [];
      const t = createTheme(base, {
        themeVariables: {
          primaryColor: given,
          mainBkg: given,
          cScale0: given,
          cScaleLabel: ['red', given],
        },
        cssVariables: false,
        warn: (w) => warnings.push(w),
      });
      const plain = createTheme(base, { cssVariables: false });
      for (const name of ['primaryColor', 'mainBkg', 'nodeBorder'])
        expect(t.color(name), `${name} ${given}`).toBe(plain.color(name));
      // One refused entry drops its whole list (D545).
      for (const name of ['cScale', 'cScaleLabel'] as const)
        expect(t.palette(name), `${name} ${given}`).toEqual(plain.palette(name));
      expect(
        warnings.map((w) => [w.code, /^themeVariables\.(\w+)/.exec(w.message)?.[1]]).sort()
      ).toEqual(
        ['cScale0', 'cScaleLabel', 'mainBkg', 'primaryColor'].map((n) => [
          'THEME_VARIABLE_DROPPED',
          n,
        ])
      );
    }
  });

  it('keeps every form of colour CSS knows', () => {
    for (const given of [
      'LightSlateGrey',
      'transparent',
      'none',
      'currentColor',
      'inherit',
      'CanvasText',
      '#f9f8',
      'color-mix(in srgb, red 50%, blue)',
      'var(--mermaid-primaryColor)',
    ]) {
      const warnings: ThemeWarning[] = [];
      const t = createTheme(base, {
        themeVariables: { mainBkg: given, cScale0: given },
        cssVariables: false,
        warn: (w) => warnings.push(w),
      });
      expect(t.color('mainBkg')).toBe(given);
      expect(t.palette('cScale')[0]).toBe(given);
      expect(warnings).toEqual([]);
    }
  });

  it('accepts the colour functions on the allow-list, leaving them to CSS', () => {
    const t = createTheme(base, { themeVariables: { primaryColor: 'oklch(70% 0.1 200)' } });
    t.color('mainBkg');
    expect(t.rootStyle()['--_p']).toBe('var(--mermaid-primaryColor,oklch(70% 0.1 200))');
  });
});

describe('createTheme: base derives by rule (#797, v12 theme-base)', () => {
  const lit = (themeVariables?: Record<string, unknown>) =>
    createTheme(base, { cssVariables: false, themeVariables });

  it('keeps the stock values with no override', () => {
    const t = lit();
    expect(['secondaryColor', 'tertiaryColor', 'lineColor', 'arrowheadColor'].map(t.value)).toEqual(
      ['#f4ddff', '#f6f9ff', '#0b0b0b', '#0b0b0b']
    );
  });

  it('turns secondaryColor and tertiaryColor with primaryColor, as v12 adjust does', () => {
    // khroma: adjust('#3366cc', { h: -120 }) = hsl(100, 60%, 50%); { h: 180, l: 5 } = hsl(40, 60%, 55%).
    const t = lit({ primaryColor: '#3366cc' });
    expect(t.value('secondaryColor')).toBe('#66cc33');
    expect(t.value('tertiaryColor')).toBe('#d1a347');
    expect(t.value('clusterBkg')).toBe('#d1a347');
    // Edge labels sit on the background, whatever primaryColor is (D628).
    expect(t.value('edgeLabelBackground')).toBe(t.value('background'));
  });

  it('inverts background for lineColor and arrowheadColor', () => {
    const t = lit({ background: '#222222' });
    expect(t.value('lineColor')).toBe('#dddddd');
    expect(t.value('arrowheadColor')).toBe('#dddddd');
    expect(t.value('defaultLinkColor')).toBe('#dddddd');
  });

  it("keeps the author's value; arrowheads follow an author's lineColor, as v12's .marker (D575)", () => {
    const t = lit({ primaryColor: '#3366cc', secondaryColor: '#123456', lineColor: '#ff0000' });
    expect(t.value('secondaryColor')).toBe('#123456');
    expect(t.value('tertiaryColor')).toBe('#d1a347');
    expect(t.value('lineColor')).toBe('#ff0000');
    expect(t.value('arrowheadColor')).toBe('#ff0000');
  });

  it('draws errors in the tertiary colours, as v12 theme-base (#825)', () => {
    expect(['errorBkgColor', 'errorTextColor'].map(lit().value)).toEqual(['#f6f9ff', '#333333']);
    const t = lit({ primaryColor: '#3366cc', darkMode: true });
    expect(t.value('errorBkgColor')).toBe(t.value('tertiaryColor'));
    expect(t.value('errorTextColor')).toBe(t.value('tertiaryTextColor'));
    const own = lit({ tertiaryColor: '#123456', tertiaryTextColor: '#fedcba' });
    expect(['errorBkgColor', 'errorTextColor'].map(own.value)).toEqual(['#123456', '#fedcba']);
  });

  it("keeps v12's note colours, which neither darkMode nor primaryTextColor moves (#825)", () => {
    for (const themeVariables of [{ darkMode: true }, { primaryTextColor: '#2a4d69' }]) {
      const t = lit(themeVariables);
      expect(['noteBkgColor', 'noteTextColor'].map(t.value)).toEqual(['#fff5ad', '#333333']);
    }
  });

  it('writes the fallbacks as CSS over the primaryColor and background aliases (R-THEME-4)', () => {
    const t = createTheme(base);
    t.color('secondaryColor');
    t.color('tertiaryColor');
    t.color('lineColor');
    expect(t.rootStyle()).toEqual({
      '--_s': 'var(--mermaid-secondaryColor,hsl(from var(--_p) calc(h - 120) s l / alpha))',
      '--_t':
        'var(--mermaid-tertiaryColor,hsl(from hsl(from var(--_p) calc(h + 180) s l / alpha) h s clamp(0, l + 5, 100) / alpha))',
      '--_l':
        'var(--mermaid-lineColor,color(from var(--_bg) srgb calc(1 - r) calc(1 - g) calc(1 - b) / alpha))',
      '--_p': 'var(--mermaid-primaryColor,#fff4dd)',
      '--_bg': 'var(--mermaid-background,#f4f4f4)',
    });
  });
});

describe('createTheme: the named classic themes pin v12 constructor values (#798, #773)', () => {
  // v12 sets mainBkg as a literal in each constructor and never recomputes it from primaryColor.
  const MAIN_BKG: readonly [ThemeName, string][] = [
    ['classic', '#ececff'],
    ['classic-dark', '#1f2020'],
    ['forest', '#cde498'],
    ['neutral', '#eeeeee'],
  ];

  it.each(MAIN_BKG)(
    '%s keeps mainBkg and actorBkg %s under a primaryColor override',
    async (name, fill) => {
      const t = createTheme(await loadTheme(name), {
        cssVariables: false,
        themeVariables: { primaryColor: '#ffcc00' },
      });
      expect([t.value('primaryColor'), t.value('mainBkg'), t.value('actorBkg')]).toEqual([
        '#ffcc00',
        fill,
        fill,
      ]);
    }
  );

  it.each(MAIN_BKG)(
    '%s: --mermaid-mainBkg repaints nodes, --mermaid-primaryColor does not (R-THEME-3)',
    async (name, fill) => {
      const t = createTheme(await loadTheme(name));
      expect(t.color('mainBkg')).toBe('var(--_mb)');
      expect(t.rootStyle()).toEqual({ '--_mb': `var(--mermaid-mainBkg,${fill})` });
    }
  );

  it("keeps v12's borders and text inks, which no base colour moves; arrowheads follow lineColor", async () => {
    const t = createTheme(await loadTheme('classic'), {
      cssVariables: false,
      themeVariables: { primaryColor: '#2a4d69', secondaryColor: '#2a4d69', lineColor: '#ff0000' },
    });
    const names = [
      'primaryBorderColor',
      'secondaryBorderColor',
      'tertiaryBorderColor',
      'secondaryTextColor',
      'tertiaryTextColor',
      'arrowheadColor',
    ];
    expect(names.map(t.value)).toEqual([
      '#c7c7f1',
      '#eeeebc',
      '#e3f1c7',
      '#000021',
      '#060013',
      '#ff0000',
    ]);
  });

  it("derives dark's note and cluster fills from mainBkg, as v12's secondBkg", async () => {
    const t = createTheme(await loadTheme('classic-dark'), {
      cssVariables: false,
      themeVariables: { mainBkg: '#ff0000' },
    });
    // v12 theme-dark updateColors: secondBkg = lighten(mainBkg, 16), hsl(0, 100%, 66%).
    expect(['noteBkgColor', 'clusterBkg'].map(t.value)).toEqual(['#ff5252', '#ff5252']);
    const own = createTheme(await loadTheme('classic-dark'), { cssVariables: false });
    expect(['noteBkgColor', 'clusterBkg'].map(own.value)).toEqual(['#474949', '#474949']);
  });

  // D656: the canvas inputs carry a base colour as v12 12.2.0's diagrams keep it. Where v12 keeps
  // the constructor value under an override of the base colour, the theme pins it (`classic`
  // all four, `classic-dark` the line); elsewhere, and in `base`, the input follows the base colour.
  const OVERRIDE = '#ffcc00';
  const CANVAS: readonly [input: string, base: string, ThemeName, pinned: string | null][] = [
    ['canvasBkg', 'background', 'classic', '#ffffff'],
    ['canvasBkg', 'background', 'classic-dark', null],
    ['canvasBkg', 'background', 'forest', null],
    ['canvasBkg', 'background', 'neutral', null],
    ['canvasBkg', 'background', 'base', null],
    ['canvasLineColor', 'lineColor', 'classic', '#333333'],
    ['canvasLineColor', 'lineColor', 'classic-dark', '#d3d3d3'],
    ['canvasLineColor', 'lineColor', 'forest', null],
    ['canvasLineColor', 'lineColor', 'neutral', null],
    ['canvasLineColor', 'lineColor', 'base', null],
    ['canvasTextColor', 'primaryTextColor', 'classic', '#131300'],
    ['canvasTextColor', 'primaryTextColor', 'classic-dark', null],
    ['canvasTextColor', 'primaryTextColor', 'forest', null],
    ['canvasTextColor', 'primaryTextColor', 'neutral', null],
    ['canvasTextColor', 'primaryTextColor', 'base', null],
    ['canvasItemBkg', 'primaryColor', 'classic', '#ececff'],
    ['canvasItemBkg', 'primaryColor', 'classic-dark', null],
    ['canvasItemBkg', 'primaryColor', 'forest', null],
    ['canvasItemBkg', 'primaryColor', 'neutral', null],
    ['canvasItemBkg', 'primaryColor', 'base', null],
    // The third item fill and the node fill (#1035): only `classic` keeps them.
    ['canvasItemBkg3', 'tertiaryColor', 'classic', '#f9ffec'],
    ['canvasItemBkg3', 'tertiaryColor', 'classic-dark', null],
    ['canvasItemBkg3', 'tertiaryColor', 'forest', null],
    ['canvasItemBkg3', 'tertiaryColor', 'neutral', null],
    ['canvasItemBkg3', 'tertiaryColor', 'base', null],
    ['canvasNodeBkg', 'mainBkg', 'classic', '#ececff'],
    ['canvasNodeBkg', 'mainBkg', 'classic-dark', null],
    ['canvasNodeBkg', 'mainBkg', 'forest', null],
    ['canvasNodeBkg', 'mainBkg', 'neutral', null],
    ['canvasNodeBkg', 'mainBkg', 'base', null],
    // The guide input (D656, #1041): v12's named classic themes keep their gantt
    // outline/marker colour under every override, so all four pin it.
    ['guideLineColor', 'lineColor', 'classic', '#333333'],
    ['guideLineColor', 'lineColor', 'classic-dark', '#d3d3d3'],
    ['guideLineColor', 'lineColor', 'forest', '#000000'],
    ['guideLineColor', 'lineColor', 'neutral', '#666666'],
    ['guideLineColor', 'lineColor', 'base', null],
  ];

  it.each(CANVAS)(
    '%s is the theme’s %s with no override, and under its override (%s) keeps %s',
    async (input, baseName, name, pinned) => {
      const own = createTheme(await loadTheme(name), { cssVariables: false });
      const t = createTheme(await loadTheme(name), {
        cssVariables: false,
        themeVariables: { [baseName]: OVERRIDE },
      });
      expect(own.value(input)).toBe(own.value(baseName));
      expect(t.value(input)).toBe(pinned ?? OVERRIDE);
    }
  );

  it.each(CANVAS.filter(([, , name]) => name === 'classic'))(
    'classic keeps %s (from %s) under a mainBkg override and takes the author’s own value',
    async (input, _base, name, pinned) => {
      const spec = await loadTheme(name);
      const kept = createTheme(spec, {
        cssVariables: false,
        themeVariables: { mainBkg: OVERRIDE },
      });
      const own = createTheme(spec, { cssVariables: false, themeVariables: { [input]: OVERRIDE } });
      expect([kept.value(input), own.value(input)]).toEqual([pinned, OVERRIDE]);
    }
  );

  it('keeps the error and note colours under darkMode, as v12', async () => {
    const t = createTheme(await loadTheme('forest'), {
      cssVariables: false,
      themeVariables: { darkMode: true },
    });
    expect(['errorBkgColor', 'errorTextColor', 'noteBkgColor'].map(t.value)).toEqual([
      '#552222',
      '#552222',
      '#fff5ad',
    ]);
  });
});

describe('createTheme: output.cssVariables false (ADR-4)', () => {
  it('writes literal colours and no root aliases', () => {
    const t = createTheme(base, { cssVariables: false });
    expect(t.color('mainBkg')).toBe('#fff4dd');
    expect(t.color('nodeBorder')).toBe('#d9cfbc');
    expect(t.length('strokeWidth')).toBe(1);
    expect(t.rootStyle()).toEqual({});
  });
});

describe('createTheme: shape tokens (R-THEME-11)', () => {
  it('exposes tokens as CSS variables and as numbers for geometry', () => {
    const t = createTheme(base, { themeVariables: { radius: '8px', strokeWidth: 3 } });
    expect(t.number('radius')).toBe(8);
    expect(t.number('fontSize')).toBe(16);
    expect(t.length('strokeWidth')).toBe('var(--_sw)');
    expect(t.rootStyle()).toEqual({ '--_sw': 'var(--mermaid-strokeWidth,3px)' });
    expect(t.font()).toBe('var(--_ff)');
  });
});

describe('createTheme: opacity (D221, D707)', () => {
  // A diagram's opacity variable, 0.7 in the classic family (as pie's slices, #325).
  const OPACITY: DiagramThemeTable = {
    vars: { sliceOpacity: { alias: 'so', kind: 'opacity' } },
    rules: { light: {} },
    families: { classic: { tokens: { sliceOpacity: 0.7 } } },
  };

  it('reads an opacity as a number in [0, 1], with no CSS variable', () => {
    const t = createTheme(base, { diagram: OPACITY });
    expect(t.number('sliceOpacity')).toBe(0.7);
    expect(t.rootStyle()).toEqual({});
    expect(() => t.color('sliceOpacity')).toThrow(TypeError);
    expect(() => t.length('sliceOpacity')).toThrow(TypeError);
  });

  it('takes a number or a numeric string between 0 and 1', () => {
    for (const [given, read] of [
      [0.4, 0.4],
      ['0.25', 0.25],
      [0, 0],
      [1, 1],
      [' 0.5 ', 0.5],
      ['1.0', 1],
      // D707: a percentage from 0% to 100%, as CSS takes it, read as N/100.
      ['50%', 0.5],
      ['0%', 0],
      ['100%', 1],
      [' 33.5% ', 0.335],
      ['7%', 0.07],
      // Kept to 6 decimals: no float noise, no exponent.
      ['14.3%', 0.143],
      ['0.00001%', 0],
      ['0.0001%', 0.000001],
    ] as const) {
      const t = createTheme(base, { diagram: OPACITY, themeVariables: { sliceOpacity: given } });
      expect(t.number('sliceOpacity'), String(given)).toBe(read);
    }
  });

  it('drops anything else with a warning and keeps the theme value', () => {
    for (const given of [
      1.5,
      -0.1,
      '1.01',
      '0.5px',
      '.5',
      'abc',
      'var(--x)',
      NaN,
      true,
      '150%',
      '100.5%',
      '-1%',
      '50 %',
      '%',
      '.5%',
      '50%%',
    ]) {
      const warnings: ThemeWarning[] = [];
      const t = createTheme(base, {
        diagram: OPACITY,
        themeVariables: { sliceOpacity: given },
        warn: (w) => warnings.push(w),
      });
      expect(t.number('sliceOpacity'), String(given)).toBe(0.7);
      expect(
        warnings.map((w) => w.code),
        String(given)
      ).toEqual(['THEME_VARIABLE_DROPPED']);
    }
  });
});

describe('createTheme: drop shadow (#85)', () => {
  const BLACK_SHADOW = 'drop-shadow(4px 4px 0 rgb(0 0 0 / 0.06))';
  const WHITE_SHADOW = 'drop-shadow(4px 4px 0 rgb(255 255 255 / 0.06))';

  it.each([
    ['redux', BLACK_SHADOW],
    ['redux-color', BLACK_SHADOW],
    ['redux-dark', WHITE_SHADOW],
    ['redux-dark-color', WHITE_SHADOW],
    // D909: default and dark keep the shadow of redux-color and redux-dark-color.
    ['default', BLACK_SHADOW],
    ['dark', WHITE_SHADOW],
    ['classic', 'none'],
    ['classic-dark', 'none'],
    ['forest', 'none'],
    ['neutral', 'none'],
    ['base', 'none'],
    // v12 theme-neo.js, normalised (D181).
    ['neo', 'drop-shadow(0 1px 2px rgb(0 0 0 / 0.25))'],
    // v12 theme-neo-dark.js, normalised (D181).
    ['neo-dark', 'drop-shadow(1px 2px 2px rgb(185 185 185 / 0.2))'],
  ] as const)('%s has dropShadow %s', async (name, value) => {
    const t = createTheme(await loadTheme(name), { cssVariables: false });
    expect(t.value('dropShadow')).toBe(value);
    expect(t.filter('dropShadow')).toBe(value);
  });

  it('references the shadow through an alias, with the theme value as fallback', async () => {
    const t = createTheme(await loadTheme('redux-color'));
    expect(t.filter('dropShadow')).toBe('var(--_ds)');
    expect(t.rootStyle()).toEqual({ '--_ds': `var(--mermaid-dropShadow,${BLACK_SHADOW})` });
    const w = streamWriter();
    w.leaf('svg', { style: styleText(t.rootStyle()), filter: t.filter('dropShadow') });
    assertInert(w.finish());
  });

  it('takes a themeVariables override, including none', async () => {
    const spec = await loadTheme('redux-color');
    const off = createTheme(spec, { themeVariables: { dropShadow: 'none' }, cssVariables: false });
    expect(off.value('dropShadow')).toBe('none');
    const red = createTheme(spec, {
      themeVariables: { dropShadow: 'drop-shadow(2px 2px 0 red)' },
      cssVariables: false,
    });
    expect(red.value('dropShadow')).toBe('drop-shadow(2px 2px 0 red)');
  });

  it.each(['url(#drop-shadow)', 'blur(4px)', 'drop-shadow(4px 4px 0 red) url(x)', 42])(
    'drops an unsafe override %j with THEME_VARIABLE_DROPPED',
    async (value) => {
      const warnings: ThemeWarning[] = [];
      const t = createTheme(await loadTheme('redux-color'), {
        themeVariables: { dropShadow: value },
        cssVariables: false,
        warn: (w) => warnings.push(w),
      });
      expect(t.value('dropShadow')).toBe(BLACK_SHADOW);
      expect(warnings.map((w) => w.code)).toEqual(['THEME_VARIABLE_DROPPED']);
    }
  );
});

describe('createTheme: author fills get contrasting ink (R-THEME-12)', () => {
  it('keeps the theme ink when it reads, and picks one that does otherwise', () => {
    const t = createTheme(base);
    expect(t.ink('#ffffff')).toBeUndefined();
    expect(t.ink('#f9f')).toBeUndefined();
    expect(t.ink('#000080')).toBe('#ffffff');
    expect(t.ink('darkred')).toBe('#ffffff');
    // Unknown or mostly transparent fills keep the theme ink.
    expect(t.ink('var(--mermaid-x)')).toBeUndefined();
    expect(t.ink('rgba(0,0,0,0.2)')).toBeUndefined();
  });
});

describe('standalone SVG (R-THEME-2)', () => {
  it('renders with no host CSS: every alias carries its fallback, and the output is inert', () => {
    const t = createTheme(base);
    const fill = t.color('mainBkg');
    const stroke = t.color('nodeBorder');
    const width = t.length('strokeWidth');
    // The body is rendered first; rootStyle() then holds every alias it used.
    const w = streamWriter();
    w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', style: styleText(t.rootStyle()) });
    w.leaf('rect', { width: 10, height: 10, fill, stroke, 'stroke-width': width });
    w.close();
    const svg = w.finish();
    assertInert(svg);
    expect(svg).toContain('--_p:var(--mermaid-primaryColor,#fff4dd)');
    expect(svg).toContain('fill="var(--_mb)"');
    // Every var(--_x) used is declared on the root.
    for (const m of svg.matchAll(/var\((--_\w+)\)/g)) expect(svg).toContain(m[1] + ':');
  });
});

describe('createTheme: extra rules (config fragments, D153)', () => {
  it('reads a variable a rule table adds as a colour aliased by its name', async () => {
    const spec = await loadTheme('classic');
    const theme = createTheme(spec, { rules: { fixtureInk: 'primaryTextColor' } });
    expect(theme.color('fixtureInk')).toBe('var(--_fixtureInk)');
    expect(theme.value('fixtureInk')).toBe(theme.value('primaryTextColor'));
    expect(theme.rootStyle()).toHaveProperty('--_fixtureInk');
    const set = createTheme(spec, {
      rules: { fixtureInk: 'primaryTextColor' },
      themeVariables: { fixtureInk: '#ff0000' },
    });
    expect(set.value('fixtureInk')).toBe('#ff0000');
  });
});

describe('createTheme: series colours follow cScale overrides (#1202, D334)', () => {
  // v12: redux-color and redux-dark-color `pie<i+1> ||= cScale<i>`; classic-dark and neutral
  // `pie<i> = cScale<i>`, the twelfth `cScale0` (D228).
  const OFFSETS: readonly [ThemeName, number][] = [
    ['redux-color', 0],
    ['redux-dark-color', 0],
    // D909: default and dark are redux-color and redux-dark-color here.
    ['default', 0],
    ['dark', 0],
    ['classic-dark', 1],
    ['neutral', 1],
  ];
  const series = (t: ReturnType<typeof createTheme>) => t.palette('seriesColorArray').slice(0, 12);
  const scale = (t: ReturnType<typeof createTheme>, offset: number) =>
    Array.from({ length: 12 }, (_, i) => t.palette('cScale')[(i + offset) % 12]);

  it.each(OFFSETS)('%s: series slots 0-11 are cScale shifted by %i', async (name, offset) => {
    const t = createTheme(await loadTheme(name), { cssVariables: false });
    expect(series(t)).toEqual(scale(t, offset));
  });

  it.each(OFFSETS)('%s: a cScale1 override moves its series slot', async (name, offset) => {
    const spec = await loadTheme(name);
    const plain = series(createTheme(spec, { cssVariables: false }));
    const t = createTheme(spec, { cssVariables: false, themeVariables: { cScale1: '#ff0000' } });
    const slot = (1 - offset + 12) % 12;
    expect(series(t)).toEqual(plain.map((c, i) => (i === slot ? '#ff0000' : c)));
  });
});

describe('createTheme: public surface, unknown override kind, and ink parity', () => {
  it('supports destructuring methods and object spread without leaking internal state', () => {
    const t = createTheme(base);
    const {
      color,
      outline,
      gradient,
      length,
      number,
      padding,
      font,
      filter,
      value,
      rgba,
      authorColor,
      ink,
      rootStyle,
      rootStyleText,
      autoDeclarations,
      palette,
      paletteRgba,
    } = t;
    expect(color('mainBkg')).toBe('var(--_mb)');
    expect(outline('nodeBorder')).toBe('var(--_nb)');
    expect(gradient()).toBeUndefined();
    expect(length('strokeWidth')).toBe('var(--_sw)');
    expect(number('strokeWidth')).toBeGreaterThan(0);
    expect(padding('nodePaddingX', 10)).toBeGreaterThan(0);
    expect(font()).toBe('var(--_ff)');
    expect(filter('dropShadow')).toBe('var(--_ds)');
    expect(value('mainBkg')).toMatch(/^#/);
    expect(rgba('mainBkg')).toBeDefined();
    expect(authorColor('mainBkg')).toBeUndefined();
    expect(ink('#000080')).toBe('#ffffff');
    expect(rootStyle()).toHaveProperty('--_mb');
    expect(rootStyleText()).toContain('--_mb:');
    expect(autoDeclarations()).toBeUndefined();
    expect(palette('cScale').length).toBeGreaterThan(0);
    expect(paletteRgba('cScale').length).toBeGreaterThan(0);

    const expectedKeys = [
      'authorColor',
      'autoDeclarations',
      'color',
      'cssVariables',
      'dark',
      'filter',
      'font',
      'gradient',
      'ink',
      'length',
      'name',
      'number',
      'outline',
      'padding',
      'palette',
      'paletteRgba',
      'rgba',
      'rootStyle',
      'rootStyleText',
      'value',
    ];
    const copy = { ...t };
    expect(Object.keys(copy).sort()).toEqual(expectedKeys);
    expect(Object.getOwnPropertyNames(t).sort()).toEqual(expectedKeys);
    expect(copy.color('primaryColor')).toBe('var(--_p)');
  });

  it('drops overrides for an unknown diagram variable kind with THEME_VARIABLE_DROPPED', () => {
    const warnings: ThemeWarning[] = [];
    createTheme(base, {
      diagram: {
        vars: {
          customUnknown: { alias: 'cu', kind: 'unknown' as never },
          protoKey: { alias: 'pk', kind: 'toString' as never },
          numUnknown: { alias: 'nu', kind: 'unknown' as never },
        },
        rules: { light: {}, dark: {} },
      },
      themeVariables: { customUnknown: 'value', protoKey: 'value', numUnknown: 42 },
      warn: (w) => warnings.push(w),
    });
    expect(warnings.map((w) => w.code)).toEqual([
      'THEME_VARIABLE_DROPPED',
      'THEME_VARIABLE_DROPPED',
      'THEME_VARIABLE_DROPPED',
    ]);
  });

  it('ink() matches contrastRatio(BLACK/WHITE, bg) across the greyscale and crossover boundary', () => {
    // Low-contrast nodeTextColor forces ink() onto the black-vs-white contrast branch.
    const t = createTheme(base, { themeVariables: { nodeTextColor: '#767676' } });
    const linear = (c: number) => {
      const s = c / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    const lum = (r: number, g: number, b: number) =>
      0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
    const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const lBlack = lum(0, 0, 0);
    const lWhite = lum(255, 255, 255);
    expect(lBlack).toBe(0);
    expect(lWhite).toBe(1);
    expect(lWhite + 0.05).toBe(1.05);
    // Test greyscale near the crossover (#757575..#777777) and RGB triples around lbg ≈ 0.17912878.
    const samples: readonly [number, number, number][] = [
      [117, 117, 117],
      [118, 118, 118],
      [119, 119, 119],
      [118, 117, 119],
      [117, 118, 118],
      [255, 0, 0],
      [0, 128, 0],
      [0, 0, 255],
    ];
    for (const [r, g, b] of samples) {
      const hex = '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('');
      const lbg = lum(r, g, b);
      const expected = ratio(lBlack, lbg) >= ratio(lWhite, lbg) ? '#000000' : '#ffffff';
      // Skip if #767676 itself meets AA (>= 4.5) against this sample.
      if (ratio(lum(0x76, 0x76, 0x76), lbg) >= 4.5) continue;
      expect(t.ink(hex), hex).toBe(expected);
    }
  });
});

describe('createTheme: each theme its own methods (review B1, R3.2)', () => {
  const METHODS = [
    'color',
    'outline',
    'gradient',
    'length',
    'number',
    'padding',
    'font',
    'filter',
    'value',
    'authorColor',
    'rgba',
    'ink',
    'rootStyle',
    'rootStyleText',
    'autoDeclarations',
    'paletteRgba',
    'palette',
  ] as const;

  it('gives every theme fresh function objects, also from kept parts', () => {
    const a = createTheme(base);
    const b = createTheme(base);
    for (const name of METHODS) expect(a[name], name).not.toBe(b[name]);
    (a.value as unknown as { tag?: number }).tag = 1;
    expect((createTheme(base).value as unknown as { tag?: number }).tag).toBeUndefined();
  });

  it('draws an outline through the theme’s own color method', () => {
    const t = createTheme(base);
    t.color = () => 'PATCHED' as never;
    expect(t.outline('nodeBorder')).toBe('PATCHED');
  });

  it('names an unknown variable a font() call recorded when the root style is asked for', () => {
    for (const method of ['rootStyle', 'rootStyleText'] as const) {
      const t = createTheme(base);
      expect(() => t.font('nope')).toThrow(new TypeError('Unknown theme variable "nope"'));
      expect(() => t[method]()).toThrow(new TypeError('Unknown theme variable "nope"'));
    }
  });

  it('preserves the options receiver when calling idPrefix for an enabled gradient', async () => {
    const neo = await loadTheme('neo');
    const opts = {
      prefix: 'scoped-id',
      idPrefix(this: { prefix: string }) {
        return this.prefix;
      },
    };
    const withGrad = createTheme(neo, opts);
    expect(withGrad.gradient()?.id).toBe('scoped-id-gradient');

    let read = 0;
    const withoutGrad = createTheme(base, {
      get idPrefix() {
        read++;
        return () => 'never';
      },
    });
    expect(withoutGrad.gradient()).toBeUndefined();
    expect(read).toBe(0);
  });
});
