/**
 * Sequence's own theme variables (spec #414 T2, D331): its geometry and the participant and
 * fragment colours that follow a shared one live in the plugin's table, keyed by family, and
 * resolve through `createTheme` as in v12.
 */
import type { DiagramPlugin } from '@mermaid-js/core';
import { THEME_VARIABLES, createTheme, loadTheme } from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { sequence } from '../plugin.ts';

const { theme: table }: Pick<DiagramPlugin, 'id' | 'theme'> = sequence;
const OWN = [
  'actorTextColor',
  'actorLineColor',
  'signalColor',
  'signalTextColor',
  'labelBoxBkgColor',
  'labelBoxBorderColor',
  'labelTextColor',
  'loopTextColor',
  'activationBkgColor',
  'activationBorderColor',
  'sequenceNumberColor',
  'rectBkgColor',
];
const GEOMETRY = [
  'actorRadius',
  'actorGlyphBand',
  'messageEndGap',
  'labelBoxExtraHeight',
  'actorFooterPadding',
];

describe('the sequence theme table (#414 T2)', () => {
  it('owns its variables; core no longer names them', () => {
    expect(Object.keys(table.vars).sort()).toEqual([...OWN, ...GEOMETRY].sort());
    for (const name of [...OWN, ...GEOMETRY]) expect(THEME_VARIABLES[name], name).toBeUndefined();
  });

  it('reads the participant fill and border from core, which usecase reads too (#561, D474)', async () => {
    for (const name of ['actorBkg', 'actorBorder'])
      expect(THEME_VARIABLES[name]?.usedBy, name).toEqual(['sequence', 'usecase']);
    const t = createTheme(await loadTheme('default'), { cssVariables: false, diagram: table });
    expect(t.value('actorBkg')).toBe(t.value('mainBkg'));
    expect(t.value('labelBoxBkgColor')).toBe(t.value('actorBkg'));
    // `default` uses soft lifelines (#c3c6dc, D907); other themes follow actorBorder.
    expect(t.value('actorLineColor')).toBe('#c3c6dc');
    const base = createTheme(await loadTheme('base'), { cssVariables: false, diagram: table });
    expect(base.value('actorLineColor')).toBe(base.value('actorBorder'));
  });

  it('takes v12 neo geometry in the default, redux and neo families, classic elsewhere', async () => {
    const at = async (name: string) => {
      const t = createTheme(await loadTheme(name as 'default'), { diagram: table });
      return GEOMETRY.map((g) => t.number(g));
    };
    for (const name of ['forest', 'neutral', 'base'])
      expect(await at(name), name).toEqual([3, 0, 0, 0, 0]);
    for (const name of ['default', 'dark', 'redux', 'redux-dark-color', 'neo', 'neo-dark'])
      expect(await at(name), name).toEqual([6, 44, 3, 15, 30]);
  });

  it("fills a colourless rect as v12's theme files do (#774)", async () => {
    const at = async (name: string) => {
      const t = createTheme(await loadTheme(name as 'default'), {
        diagram: table,
        cssVariables: false,
      });
      return [t.value('rectBkgColor'), t.value('tertiaryColor')];
    };
    // theme-base and the classic themes, and the dark neo and redux themes: tertiaryColor.
    for (const name of ['default', 'base', 'dark', 'forest', 'neutral', 'neo-dark', 'redux-dark']) {
      const [rect, tertiary] = await at(name);
      expect(rect, name).toBe(tertiary);
    }
    // theme-neo, theme-redux and theme-redux-color: the white background darkened 4 (v12 hsl(0, 0%, 96%)).
    for (const name of ['neo', 'redux', 'redux-color'])
      expect((await at(name))[0], name).toBe('#f5f5f5');
  });

  it('derives the participant and label colours as v12 theme-base does', async () => {
    // forest pins v12's mainBkg (#798), so its participants follow mainBkg, not primaryColor.
    const t = createTheme(await loadTheme('forest'), {
      diagram: table,
      themeVariables: { mainBkg: '#123456', actorTextColor: '#654321' },
      cssVariables: false,
    });
    expect(t.value('actorBkg')).toBe('#123456');
    expect(t.value('labelBoxBkgColor')).toBe('#123456');
    expect(t.value('actorLineColor')).toBe(t.value('actorBorder'));
    expect(t.value('actorTextColor')).toBe('#654321');
    expect([t.value('labelTextColor'), t.value('loopTextColor')]).toEqual(['#654321', '#654321']);
  });

  it("reads each theme's shared inputs in the theme's own shape (D332, inline)", async () => {
    const decl = async (name: string, v: string) => {
      const t = createTheme(await loadTheme(name as 'default'), { diagram: table });
      t.color(v);
      return Object.values(t.rootStyle())[0];
    };
    // default pins mutedBkg (#dfe1fb, D907), base derives it from secondaryColor.
    expect(await decl('default', 'activationBkgColor')).toBe(
      'var(--mermaid-activationBkgColor,#dfe1fb)'
    );
    expect(await decl('base', 'activationBkgColor')).toBe(
      'var(--mermaid-activationBkgColor,var(--_s))'
    );
    expect(await decl('forest', 'signalColor')).toBe('var(--mermaid-signalColor,#333333)');
    expect(await decl('neutral', 'actorTextColor')).toBe('var(--mermaid-actorTextColor,#333333)');
    expect(await decl('dark', 'sequenceNumberColor')).toBe(
      'var(--mermaid-sequenceNumberColor,color(from var(--_l) srgb calc(1 - r) calc(1 - g) calc(1 - b) / alpha))'
    );
    // The fragment tab reads the participant border unless the theme writes a frame border.
    expect(await decl('base', 'labelBoxBorderColor')).toBe(
      'var(--mermaid-labelBoxBorderColor,var(--_ar))'
    );
    expect(await decl('default', 'labelBoxBorderColor')).toBe(
      'var(--mermaid-labelBoxBorderColor,#b9bdf0)'
    );
    expect(await decl('forest', 'labelBoxBorderColor')).toBe(
      'var(--mermaid-labelBoxBorderColor,#326932)'
    );
    expect(await decl('neo', 'actorBorder')).toBe('var(--mermaid-actorBorder,#b3b3b3)');
  });

  it('draws redux-dark messages white and their text in the text ink, as v12', async () => {
    for (const name of ['redux-dark', 'redux-dark-color']) {
      const t = createTheme(await loadTheme(name as 'default'), {
        diagram: table,
        cssVariables: false,
      });
      expect([t.value('signalColor'), t.value('signalTextColor')], name).toEqual([
        '#ffffff',
        t.value('textColor'),
      ]);
    }
    const neoDark = createTheme(await loadTheme('neo-dark'), {
      diagram: table,
      cssVariables: false,
    });
    expect(neoDark.value('signalColor')).toBe(neoDark.value('textColor'));
  });
});
