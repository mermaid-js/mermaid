/**
 * Requirement's theme table (spec #520 T4, D331, D435): the seven documented variables take
 * their v12 drawn values by rule, and the relation geometry follows the family (D152). Expected
 * values are what mermaid\@12.2.0 draws (rendered in headless Chromium, `look: classic` for the
 * classic themes and `look: neo` for the rest): classic lines 1px, box stroke 1.3, a 20 × 20
 * chevron with 1px strokes; neo lines and marker strokes `strokeWidth`, the chevron at 0.8.
 */
import {
  contrastRatio,
  createTheme,
  loadTheme,
  parseColor,
  THEME_NAMES,
  THEME_VARIABLES,
  type Rgba,
} from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { theme as table } from './table.ts';

const OWN = [
  'requirementBackground',
  'requirementBorderColor',
  'requirementBorderSize',
  'requirementTextColor',
  'relationLabelBackground',
  'relationColor',
  'relationLabelColor',
  'relationStrokeWidth',
  'relationArrowScale',
  'requirementEdgeLabelBackground',
  'requirementEdgeLabelColor',
];
const CLASSIC = ['classic', 'classic-dark', 'forest', 'neutral', 'base'] as const;
const REDUX = ['redux', 'redux-dark', 'redux-color', 'redux-dark-color'] as const;
/** D909: the new default and dark themes, which draw as the redux family does. */
const INDIGO = ['default', 'dark'] as const;
const NEO = ['neo', 'neo-dark'] as const;

const themed = async (name: string, themeVariables?: Record<string, unknown>) =>
  createTheme(await loadTheme(name as 'default'), {
    diagram: table,
    themeVariables,
    cssVariables: false,
  });

const geometry = (t: Awaited<ReturnType<typeof themed>>) =>
  ['requirementBorderSize', 'relationStrokeWidth', 'relationArrowScale'].map((n) => t.number(n));

describe('the requirement theme table (D435)', () => {
  it('owns its variables; core names none of them', () => {
    expect(Object.keys(table.vars).sort()).toEqual([...OWN].sort());
    for (const name of OWN) expect(THEME_VARIABLES[name], name).toBeUndefined();
  });

  it('resolves every variable in every theme', async () => {
    for (const name of THEME_NAMES) {
      const t = await themed(name);
      for (const v of OWN) expect(t.value(v), `${name} ${v}`).not.toBe('');
    }
  });

  it('draws v12 classic geometry in the classic themes and v12 neo in redux and neo', async () => {
    for (const name of CLASSIC) expect(geometry(await themed(name)), name).toEqual([1.3, 1, 1]);
    for (const name of [...REDUX, ...NEO, ...INDIGO])
      expect(geometry(await themed(name)), name).toEqual([2, 2, 0.8]);
  });

  it('widens the neo lines, markers and outline with strokeWidth, never the classic ones', async () => {
    expect(geometry(await themed('redux', { strokeWidth: 5 }))).toEqual([5, 5, 0.8]);
    expect(geometry(await themed('classic', { strokeWidth: 5 }))).toEqual([1.3, 1, 1]);
    expect(
      geometry(await themed('neo', { requirementBorderSize: 3, relationArrowScale: 1 }))
    ).toEqual([3, 2, 1]);
  });

  it('colours boxes, text and relations as v12 drew them, following their shared inputs', async () => {
    const t = await themed('classic');
    expect(
      [
        'requirementBackground',
        'requirementBorderColor',
        'requirementTextColor',
        'relationColor',
      ].map((v) => t.value(v))
    ).toEqual(['#ececff', '#9370db', '#333333', '#333333']);
    const dark = await themed('classic-dark');
    expect([dark.value('relationColor'), dark.value('relationLabelColor')]).toEqual([
      '#d3d3d3',
      '#cccccc',
    ]);
    // The text ink is `nodeTextColor` where a theme writes one, else `textColor` (v12's
    // `nodeTextColor || textColor`): each v12 render's `span { color }`.
    const INK: Readonly<Record<string, string>> = {
      classic: '#333333',
      'classic-dark': '#cccccc',
      forest: '#000000',
      neutral: '#000000',
      base: '#333333',
      redux: '#28253d',
      'redux-color': '#28253d',
      'redux-dark': '#e0dfdf',
      'redux-dark-color': '#e0dfdf',
      neo: '#333333',
      'neo-dark': '#e0dfdf',
      // D909: the new default and dark themes write no nodeTextColor, so this is their textColor.
      default: '#1f2240',
      dark: '#e8e9f7',
    };
    // The relation label ink is the theme's textColor on the tag (D713, D715), which reads in
    // every theme: the same as the box text but in redux-dark, redux-dark-color and neo-dark,
    // whose nodeTextColor (#e0dfdf, v12's label ink) is not their textColor.
    const LABEL_INK: Readonly<Record<string, string>> = {
      ...INK,
      'redux-dark': '#cccccc',
      'redux-dark-color': '#cccccc',
      'neo-dark': '#cccccc',
    };
    for (const name of THEME_NAMES) {
      const ink = await themed(name);
      expect([ink.value('requirementTextColor'), ink.value('relationLabelColor')], name).toEqual([
        INK[name],
        LABEL_INK[name],
      ]);
    }
    // An author's textColor reaches the text where the theme writes no nodeTextColor.
    expect((await themed('neo', { textColor: '#abcdef' })).value('requirementTextColor')).toBe(
      '#abcdef'
    );
    const o = await themed('redux', {
      mainBkg: '#123456',
      nodeBorder: '#654321',
      textColor: '#abcdef',
      lineColor: '#fedcba',
    });
    expect(
      [
        'requirementBackground',
        'requirementBorderColor',
        'requirementTextColor',
        'relationColor',
        'relationLabelColor',
      ].map((v) => o.value(v))
    ).toEqual(['#123456', '#654321', '#abcdef', '#fedcba', '#000000']);
    // The label ink follows textColor where it reads on the tag; #abcdef on redux's light tag
    // misses AA, so above it falls to black (#1322, D713).
    expect((await themed('redux', { textColor: '#123456' })).value('relationLabelColor')).toBe(
      '#123456'
    );
    const own = await themed('neo', { requirementBackground: '#010203', relationColor: '#040506' });
    expect([own.value('requirementBackground'), own.value('relationColor')]).toEqual([
      '#010203',
      '#040506',
    ]);
  });

  it('fills relation labels with edgeLabelBackground, the theme background by default (D628)', async () => {
    for (const name of [...CLASSIC, ...NEO, ...REDUX, ...INDIGO]) {
      const t = await themed(name, { edgeLabelBackground: '#abcdef' });
      expect(t.value('relationLabelBackground'), name).toBe('#abcdef');
    }
    // v12's redux `requirementEdgeLabelBackground` literals are gone: every family takes the
    // background, redux-dark's #333333 included.
    for (const name of [...CLASSIC, ...NEO, ...REDUX, ...INDIGO]) {
      const t = await themed(name);
      expect(t.value('relationLabelBackground'), name).toBe(t.value('background'));
    }
    const own = await themed('redux-dark', { relationLabelBackground: '#123456' });
    expect(own.value('relationLabelBackground')).toBe('#123456');
  });

  it('contrasts the relation label ink with the tag fill (#1322, D713)', async () => {
    const ratio = (t: Awaited<ReturnType<typeof themed>>) =>
      contrastRatio(
        parseColor(t.value('relationLabelColor')) as Rgba,
        parseColor(t.value('relationLabelBackground')) as Rgba
      );
    // The issue's repro: the dark theme's light ink on an author's light background.
    const repro = await themed('classic-dark', { background: '#fff2cc' });
    expect(ratio(repro)).toBeGreaterThanOrEqual(4.5);
    // Today's ink where it reads, else black or white, whichever reads better.
    expect(repro.value('relationLabelColor')).toBe('#000000');
    expect((await themed('classic', { background: '#123456' })).value('relationLabelColor')).toBe(
      '#ffffff'
    );
    // An author's own label ink still wins, readable or not.
    const own = await themed('classic-dark', {
      background: '#fff2cc',
      relationLabelColor: '#eeeeee',
    });
    expect(own.value('relationLabelColor')).toBe('#eeeeee');
  });

  it('reads the tag from requirementEdgeLabel*, under the v12 relationLabel* names (D715)', async () => {
    // The fill: edgeLabelBackground (or a theme's linkLabelBkg) by default; the diagram-level
    // variable recolours the tag only, and the v12 name still wins over it.
    const fill = await themed('classic', { requirementEdgeLabelBackground: '#123456' });
    expect([fill.value('relationLabelBackground'), fill.value('background')]).toEqual([
      '#123456',
      '#ffffff',
    ]);
    // The ink is contrasted with the fill actually drawn, whichever name set it.
    expect(fill.value('relationLabelColor')).toBe('#ffffff');
    const v12 = await themed('classic', {
      requirementEdgeLabelBackground: '#123456',
      relationLabelBackground: '#fff2cc',
    });
    expect([v12.value('relationLabelBackground'), v12.value('relationLabelColor')]).toEqual([
      '#fff2cc',
      '#333333',
    ]);
    // The ink: an author's requirementEdgeLabelColor reaches the tag, relationLabelColor wins.
    expect(
      (await themed('classic-dark', { requirementEdgeLabelColor: '#010203' })).value(
        'relationLabelColor'
      )
    ).toBe('#010203');
    expect(
      (
        await themed('classic-dark', {
          requirementEdgeLabelColor: '#010203',
          relationLabelColor: '#040506',
        })
      ).value('relationLabelColor')
    ).toBe('#040506');
  });

  it('chooses the relation label ink in CSS on the live tag fill (R-THEME-4)', async () => {
    const t = createTheme(await loadTheme('classic'), { diagram: table });
    t.color('relationLabelColor');
    const root = t.rootStyle();
    // The tag fill chains to the host's --mermaid-background; the ink reads the drawn fill in
    // CSS, and a host's ink under either name overrides it (D715).
    expect(root['--_rqlc']).toBe('var(--mermaid-relationLabelColor,var(--_rqec))');
    expect(root['--_rqec']).toMatch(
      /^var\(--mermaid-requirementEdgeLabelColor,color\(from color\(from var\(--_rqlb\) srgb-linear /
    );
    expect(root['--_rqlb']).toBe('var(--mermaid-relationLabelBackground,var(--_rqeb))');
    expect(root['--_rqeb']).toBe('var(--mermaid-requirementEdgeLabelBackground,var(--_el))');
    expect(root['--_el']).toBe('var(--mermaid-edgeLabelBackground,var(--_bg))');
    expect(root['--_bg']).toBe('var(--mermaid-background,#ffffff)');
  });
});
