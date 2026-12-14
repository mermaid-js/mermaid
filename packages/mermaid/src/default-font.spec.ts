/**
 * The font stacks of the built-in themes through `createMermaid().render()` in plain Node: every
 * theme draws with `Arimo, Arial, "Liberation Sans", Helvetica, sans-serif` (D895), except the
 * four redux themes, which put Recursive first (D929, mermaid-js/mermaid#9230) and still measure
 * with the Arimo table unless the site passes Recursive's.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_FONT_FAMILY, REDUX_FONT_FAMILY, type FontTable } from '@mermaid-js/core/text';
import { THEME_NAMES } from '@mermaid-js/core/theme';
import recursive from './generated/fonts/recursive.json' with { type: 'json' };
import { createMermaid } from './index.ts';

const STACK = 'Arimo, Arial, "Liberation Sans", Helvetica, sans-serif';
const REDUX_STACK = `"Recursive Variable", Recursive, ${STACK}`;
const REDUX_THEMES = ['redux', 'redux-color', 'redux-dark', 'redux-dark-color'];
const OTHER_THEMES = THEME_NAMES.filter((t) => !REDUX_THEMES.includes(t));
// The root style as the writer escapes it in the `style` attribute.
const rootFont = (stack: string): string =>
  `--_ff:var(--mermaid-fontFamily,${stack.replaceAll('"', '&quot;')})`;
const ROOT_FONT = rootFont(STACK);
const FLOW = 'flowchart LR\n  a --> b';

const renderIn = async (theme: string): Promise<string> =>
  (await createMermaid().render('f1', `---\nconfig:\n  theme: ${theme}\n---\n${FLOW}`)).svg;

describe('the default font stack (D895)', () => {
  it('is the one constant', () => {
    expect(DEFAULT_FONT_FAMILY).toBe(STACK);
  });

  it.each(OTHER_THEMES)('is the root font of theme %s', async (theme) => {
    const svg = await renderIn(theme);
    expect(svg).toContain(ROOT_FONT);
    expect(svg).not.toMatch(/trebuchet|recursive/i);
  });

  it('is the root font of a render with no config, whose theme is default (D909)', async () => {
    const { svg } = await createMermaid().render('f1', FLOW);
    expect(svg).toContain(ROOT_FONT);
    expect(svg).not.toMatch(/recursive/i);
  });

  it('is checked in each theme, not in one theme many times', async () => {
    const svgs = await Promise.all(THEME_NAMES.map(renderIn));
    // Front matter sets the theme: the themes do not all draw the same SVG.
    expect(new Set(svgs).size).toBeGreaterThan(THEME_NAMES.length / 2);
  });
});

describe('the redux font stack (D929, mermaid-js/mermaid#9230)', () => {
  it('is Recursive, then the default stack', () => {
    expect(REDUX_FONT_FAMILY).toBe(REDUX_STACK);
  });

  it('is every redux theme, and only those', () => {
    expect([...THEME_NAMES.filter((t) => REDUX_THEMES.includes(t))].sort()).toEqual(REDUX_THEMES);
  });

  it.each(REDUX_THEMES)('is the root font of theme %s', async (theme) => {
    expect(await renderIn(theme)).toContain(rootFont(REDUX_STACK));
  });
});

describe('measuring the redux themes in Node (D929, mermaid-js/mermaid#9230)', () => {
  // One word per label, so a wider font makes a wider node and never a wrapped one.
  const NODES = 'flowchart LR\n  a[Thequickbrownfoxjumps] --> b[Overthelazydog]';
  /** The width of the drawing: the viewBox's third number. */
  const width = async (theme: string, fontTables?: FontTable[]): Promise<number> => {
    const m = createMermaid();
    m.initialize({ deterministic: true, ...(fontTables && { fontTables }) });
    const { svg } = await m.render('f1', `---\nconfig:\n  theme: ${theme}\n---\n${NODES}`);
    return Number(/viewBox="[\d.-]+ [\d.-]+ ([\d.]+)/.exec(svg)?.[1]);
  };

  it('uses the Arimo table without fontTables, as before the change', async () => {
    expect(await width('redux')).toBeGreaterThan(0);
    expect(await width('redux')).toBe(await width('redux', []));
  });

  it('uses the Recursive table when the site passes mermaid/fonts/recursive.json', async () => {
    expect(await width('redux', [recursive as FontTable])).toBeGreaterThan(await width('redux'));
  });

  it('leaves the other themes alone when the Recursive table is passed', async () => {
    expect(await width('default', [recursive as FontTable])).toBe(await width('default'));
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
