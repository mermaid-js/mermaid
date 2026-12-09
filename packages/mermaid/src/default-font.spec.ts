/**
 * The default font stack (D895) through `createMermaid().render()` in plain Node: every built-in
 * theme draws and measures with `Arimo, Arial, "Liberation Sans", Helvetica, sans-serif`.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_FONT_FAMILY } from '@mermaid-js/core/text';
import { THEME_NAMES } from '@mermaid-js/core/theme';
import { createMermaid } from './index.ts';

const STACK = 'Arimo, Arial, "Liberation Sans", Helvetica, sans-serif';
// The root style as the writer escapes it in the `style` attribute.
const ROOT_FONT = `--_ff:var(--mermaid-fontFamily,${STACK.replaceAll('"', '&quot;')})`;
const FLOW = 'flowchart LR\n  a --> b';

const renderIn = async (theme: string): Promise<string> =>
  (await createMermaid().render('f1', `---\nconfig:\n  theme: ${theme}\n---\n${FLOW}`)).svg;

describe('the default font stack (D895)', () => {
  it('is the one constant', () => {
    expect(DEFAULT_FONT_FAMILY).toBe(STACK);
  });

  it('is the root font of a render with no config', async () => {
    const { svg } = await createMermaid().render('f1', FLOW);
    expect(svg).toContain(ROOT_FONT);
  });

  it.each(THEME_NAMES)('is the root font of theme %s', async (theme) => {
    const svg = await renderIn(theme);
    expect(svg).toContain(ROOT_FONT);
    expect(svg).not.toMatch(/trebuchet|recursive/i);
  });

  it('is checked in each theme, not in one theme many times', async () => {
    const svgs = await Promise.all(THEME_NAMES.map(renderIn));
    // Front matter sets the theme: the themes do not all draw the same SVG.
    expect(new Set(svgs).size).toBeGreaterThan(THEME_NAMES.length / 2);
  });
});

describe('a font family from front matter', () => {
  const renderWith = async (fontFamily: string): Promise<string> =>
    (
      await createMermaid().render(
        'f1',
        `---\nconfig:\n  fontFamily: '${fontFamily.replaceAll("'", "''")}'\n---\n${FLOW}`
      )
    ).svg;

  it('is escaped in the style attribute when it holds quotes', async () => {
    const svg = await renderWith('My "Quoted" Font, sans-serif');
    expect(svg).toContain('--_ff:var(--mermaid-fontFamily,My &quot;Quoted&quot; Font, sans-serif)');
    expect(svg).not.toContain('"Quoted"');
  });

  // The table measurer looks names up in FACES: only its own keys are faces.
  it.each(['constructor', '__proto__', 'hasOwnProperty'])(
    'renders when it is named %s, an Object.prototype key',
    async (name) => {
      expect(await renderWith(name)).toContain(`--_ff:var(--mermaid-fontFamily,${name})`);
    }
  );
});
