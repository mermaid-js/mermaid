/**
 * gitGraph's own theme variables (spec #414 T1b, D331): its label colours, inks and geometry live
 * in the plugin's table, keyed by family, and resolve through `createTheme` as in v12.
 */
import { THEME_VARIABLES, createTheme, loadTheme, type ThemeName } from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { gitGraph } from '../plugin.ts';
import { THEME_VARIABLES as OWN } from './vocabulary.ts';

const table = gitGraph.theme;
const themed = async (name: ThemeName, themeVariables?: Record<string, unknown>) =>
  createTheme(await loadTheme(name), { diagram: table, themeVariables });

describe('the gitGraph theme table (#414 T1b)', () => {
  it('owns its variables; core keeps only the git palettes mindmap reads too', () => {
    expect(Object.keys(table.vars).sort()).toEqual(Object.keys(OWN).sort());
    for (const name of Object.keys(OWN)) expect(THEME_VARIABLES[name], name).toBeUndefined();
  });

  it('writes each theme’s label shape through the badge and callout inputs (D332)', async () => {
    // classic pins v12's constructor literals; base derives from its base colours.
    const def = await themed('classic');
    expect(def.value('commitLabelColor')).toBe('#000021');
    expect(def.value('tagLabelBackground')).toBe('#ececff');
    const decl = async (name: ThemeName, v: string) => {
      const t = await themed(name);
      t.color(v);
      return t.rootStyle()['--_gtk' as keyof ReturnType<typeof t.rootStyle>];
    };
    expect(await decl('classic', 'tagLabelBackground')).toBe(
      'var(--mermaid-tagLabelBackground,#ececff)'
    );
    expect(await decl('base', 'tagLabelBackground')).toBe(
      'var(--mermaid-tagLabelBackground,var(--_p))'
    );
  });

  it('lets an author’s tagBorder fill tagLabelBorder, and tagLabelBorder win over it', async () => {
    expect((await themed('forest', { tagBorder: '#123456' })).value('tagLabelBorder')).toBe(
      '#123456'
    );
    const both = await themed('forest', { tagBorder: '#123456', tagLabelBorder: '#654321' });
    expect(both.value('tagLabelBorder')).toBe('#654321');
  });

  it('takes the inks and geometry from the family and the dark trait', async () => {
    const ink = async (n: ThemeName) => (await themed(n)).value('gitCherryPickInk');
    expect(await ink('redux')).toBe('#ffffff');
    expect(await ink('redux-dark')).toBe('#000000');
    expect(await ink('classic-dark')).toBe('#000000');
    expect(await ink('neo-dark')).toBe('#000000');
    expect(await ink('classic')).toBe('currentColor');
    // The default theme and its dark counterpart take redux's (D909).
    expect(await ink('default')).toBe('#ffffff');
    expect(await ink('dark')).toBe('#000000');
    expect((await themed('default')).number('gitCommitRadius')).toBe(7);
    expect((await themed('neo')).value('gitNodeColors')).toBe('true');
    expect((await themed('neo')).number('gitCommitRadius')).toBe(10);
    expect((await themed('redux-color')).number('gitCommitRadius')).toBe(7);
  });

  // D909: only the `indigo` family sets these; the renderer draws `nodeBorder` and the slot's
  // colour where a theme sets none.
  const D909 = ['gitInk', 'gitTextInk', 'gitBranchLabelBkg1', 'gitBranchLabelBkg7'] as const;
  const values = async (name: ThemeName, themeVariables?: Record<string, unknown>) => {
    const t = createTheme(await loadTheme(name), {
      diagram: table,
      themeVariables,
      cssVariables: false,
    });
    return D909.map((n) => t.value(n));
  };

  it('draws the first branch and the texts in the ink, and tints the label boxes, in default and dark (D909)', async () => {
    // Light: the text and line inks, and the slot's own pale fill (`bkgColorArray`).
    expect(await values('default')).toEqual(['#1f2240', '#1f2240', '#f0fdfa', '#fefce8']);
    // Dark: no pale fills, so the slot's outline colour mixed 16% into the page.
    const dark = await values('dark');
    expect(dark.slice(0, 2)).toEqual(['#e8e9f7', '#e8e9f7']);
    expect(dark.slice(2)).toEqual(['#173339', '#38311d']);
  });

  it('follows an author’s lineColor, textColor and palettes, and lets the variables be set (D909)', async () => {
    expect(
      await values('default', {
        lineColor: '#111111',
        textColor: '#222222',
        gitBranchLabelBkg7: '#777777',
      })
    ).toEqual(['#111111', '#222222', '#f0fdfa', '#777777']);
  });

  it.each(['redux-color', 'redux-dark-color', 'redux', 'classic', 'classic-dark', 'neo'] as const)(
    '%s sets none of the D909 colours',
    async (name) => {
      expect(await values(name)).toEqual(D909.map(() => 'currentColor'));
    }
  );
});
