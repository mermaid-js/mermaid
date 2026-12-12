/**
 * The `usecase.theme` default and precedence against 12.2.0 (#567): with no theme set, a
 * usecase diagram takes `usecase.theme`; a `theme` from `initialize()` or the text wins over that
 * default, and a `usecase.theme` an author sets wins over the top-level `theme` of the same
 * layer, as for gitGraph. Each case's `v12` is the theme 12.2.0 resolved, read while its parser
 * committed the model, as v12's renderer would read it, and printed once (D863, #1614). v13's
 * SVG must equal a render in that theme, under the name v13 gives it (`V13_THEME`, D909). The
 * one difference is the default itself: v12's `usecase.theme` is `redux-color`, v13's is the new
 * `default` (D909).
 */
import { describe, expect, it } from 'vitest';
import type { ThemeName } from '@mermaid-js/core/theme';
import { createMermaid } from 'mermaid';

const SOURCE = 'usecase-beta\n  actor User\n  User --> Login\n';
const FRONT = (config: string) => `---\nconfig:\n${config}---\n`;

/** The theme 12.2.0 resolved, by v12's name. */
type V12Theme = 'redux-color' | 'dark' | 'forest' | 'neutral';

/** The v13 theme that draws what each v12 theme did, but for the default (D909). */
const V13_THEME: Record<V12Theme, ThemeName> = {
  // D909: v13's `usecase.theme` default is the new `default`, where v12's was `redux-color`.
  'redux-color': 'default',
  dark: 'classic-dark',
  forest: 'forest',
  neutral: 'neutral',
};

/** The SVG v13 draws for `text` under `initialize(config)`. */
async function v13Svg(text: string, config: object = {}): Promise<string> {
  const m = createMermaid();
  m.initialize(config);
  return (await m.render('u', text)).svg;
}

describe('usecase.theme against 12.2.0 (#567)', () => {
  it('takes usecase.theme (default, D909) when no theme is set; initialize() and the text win', async () => {
    const cases: { name: string; text: string; config: object; v12: V12Theme }[] = [
      { name: 'no theme', text: SOURCE, config: {}, v12: 'redux-color' },
      { name: 'initialize', text: SOURCE, config: { theme: 'classic-dark' }, v12: 'dark' },
      {
        name: 'front matter',
        text: FRONT('  theme: forest\n') + SOURCE,
        config: {},
        v12: 'forest',
      },
      {
        name: 'front matter over initialize',
        text: FRONT('  theme: neutral\n') + SOURCE,
        config: { theme: 'classic-dark' },
        v12: 'neutral',
      },
      {
        name: 'usecase.theme over the top level in initialize',
        text: SOURCE,
        config: { theme: 'classic', usecase: { theme: 'classic-dark' } },
        v12: 'dark',
      },
      {
        name: 'usecase.theme over the top level in the front matter',
        text: FRONT('  theme: classic\n  usecase:\n    theme: forest\n') + SOURCE,
        config: {},
        v12: 'forest',
      },
    ];
    for (const { name, text, config, v12 } of cases)
      expect(await v13Svg(text, config), name).toBe(
        await v13Svg(SOURCE, { theme: V13_THEME[v12] })
      );
  });
});
