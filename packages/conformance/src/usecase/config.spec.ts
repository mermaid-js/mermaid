/**
 * The `usecase.theme` default and precedence against 12.2.0 (#567): with no theme set, a
 * usecase diagram takes `usecase.theme` (`redux-color`); a `theme` from `initialize()` or the
 * text wins over that default, and a `usecase.theme` an author sets wins over the top-level
 * `theme` of the same layer, as for gitGraph. Each case's `v12` is the theme 12.2.0 resolved,
 * read while its parser committed the model, as v12's renderer would read it, and printed once
 * (D863, #1614). v13's SVG must equal a render in that theme.
 */
import { describe, expect, it } from 'vitest';
import type { ThemeName } from '@mermaid-js/core/theme';
import { createMermaid } from 'mermaid';

const SOURCE = 'usecase-beta\n  actor User\n  User --> Login\n';
const FRONT = (config: string) => `---\nconfig:\n${config}---\n`;

/** The SVG v13 draws for `text` under `initialize(config)`. */
async function v13Svg(text: string, config: object = {}): Promise<string> {
  const m = createMermaid();
  m.initialize(config);
  return (await m.render('u', text)).svg;
}

describe('usecase.theme against 12.2.0 (#567)', () => {
  it('takes usecase.theme (redux-color) when no theme is set; initialize() and the text win', async () => {
    const cases: { name: string; text: string; config: object; v12: ThemeName }[] = [
      { name: 'no theme', text: SOURCE, config: {}, v12: 'redux-color' },
      { name: 'initialize', text: SOURCE, config: { theme: 'dark' }, v12: 'dark' },
      {
        name: 'front matter',
        text: FRONT('  theme: forest\n') + SOURCE,
        config: {},
        v12: 'forest',
      },
      {
        name: 'front matter over initialize',
        text: FRONT('  theme: neutral\n') + SOURCE,
        config: { theme: 'dark' },
        v12: 'neutral',
      },
      {
        name: 'usecase.theme over the top level in initialize',
        text: SOURCE,
        config: { theme: 'default', usecase: { theme: 'dark' } },
        v12: 'dark',
      },
      {
        name: 'usecase.theme over the top level in the front matter',
        text: FRONT('  theme: default\n  usecase:\n    theme: forest\n') + SOURCE,
        config: {},
        v12: 'forest',
      },
    ];
    for (const { name, text, config, v12 } of cases)
      expect(await v13Svg(text, config), name).toBe(await v13Svg(SOURCE, { theme: v12 }));
  });
});
