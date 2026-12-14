import { describe, expect, it } from 'vitest';
import { assertInert } from '@mermaid-js/core/svg';
import { THEME_NAMES, type ThemeName } from '@mermaid-js/core/theme';
import { renderArchitectureForTest } from '@mermaid-js/diagram-architecture/testing';
import { createMermaid } from 'mermaid';
import { hex } from '../hex.ts';
import { deterministicApi } from '../render-api.ts';
import { parseSvg } from '../svg-tree.ts';

/**
 * The plugin through the public API (#614), from the generated registry since its manifest
 * landed (#618). Its default engine is `compass` (D284), loaded lazily as any other first-party
 * engine, and the API's render is the package's render entry's, byte for byte.
 */
const SOURCE = `architecture-beta
  accTitle: Shop
  group api(cloud)[API]
  service db(database)[Database] in api
  service server(server)[Server] in api
  junction j
  db:L -[reads]-> R:server
  server:B -- T:j
`;

describe('architecture through createMermaid().render()', () => {
  it('renders with compass, as the package renders it', async () => {
    const m = createMermaid();
    expect(m.detectType(SOURCE)).toBe('architecture');
    const r = await m.render('arch', SOURCE);
    expect(r.diagramType).toBe('architecture');
    expect(r.warnings).toEqual([]);
    assertInert(r.svg);
    expect(r.svg).toContain('aria-roledescription="architecture"');
    expect(r.svg).toContain('<title id="arch-title">Shop</title>');
    const own = await renderArchitectureForTest(SOURCE, { idPrefix: 'arch' });
    // The same drawing: the API only differs in its root id and version stamp.
    expect(r.svg.replace(' id="arch"', '').replace(/data-mermaid-version="[^"]*"/, '')).toBe(
      own.svg.replace(/data-mermaid-version="[^"]*"/, '')
    );
  });

  it('renders synchronously once prepared', async () => {
    const m = createMermaid();
    await m.prepare(SOURCE);
    expect(m.renderSync(SOURCE).diagramType).toBe('architecture');
  });

  it('recolours arrowheads from archEdgeColor when archEdgeArrowColor is unset, and lets explicit archEdgeArrowColor win (D813)', async () => {
    for (const theme of THEME_NAMES) {
      const inherited = deterministicApi({
        theme,
        output: { cssVariables: false },
        themeVariables: { archEdgeColor: '#ff0000' },
      });
      const inhTree = parseSvg((await inherited.render('arch', SOURCE)).svg);
      const inhEdge = inhTree.find((n, t) => t.getAttr(n, 'class') === 'edge')[0]!;
      const inhArrow = inhTree.find((n, t) => t.getAttr(n, 'class') === 'arrow')[0]!;
      expect(hex(inhTree.getAttr(inhEdge, 'stroke')), `${theme} inherited edge`).toBe('#ff0000');
      expect(hex(inhTree.getAttr(inhArrow, 'fill')), `${theme} inherited arrow`).toBe('#ff0000');

      const explicit = deterministicApi({
        theme,
        output: { cssVariables: false },
        themeVariables: { archEdgeColor: '#ff0000', archEdgeArrowColor: '#00aa00' },
      });
      const expTree = parseSvg((await explicit.render('arch', SOURCE)).svg);
      const expEdge = expTree.find((n, t) => t.getAttr(n, 'class') === 'edge')[0]!;
      const expArrow = expTree.find((n, t) => t.getAttr(n, 'class') === 'arrow')[0]!;
      expect(hex(expTree.getAttr(expEdge, 'stroke')), `${theme} explicit edge`).toBe('#ff0000');
      expect(hex(expTree.getAttr(expArrow, 'fill')), `${theme} explicit arrow`).toBe('#00aa00');
    }

    // CSS-variable mode chains `--_aea` to `--_aec` so `--mermaid-archEdgeColor` flows to heads too.
    const css = await deterministicApi({ theme: 'classic' }).render('arch', SOURCE);
    expect(css.svg).toContain('--_aea:var(--mermaid-archEdgeArrowColor,var(--_aec))');
  });

  it('keeps default built-in arrowhead colours identical without overrides (D813)', async () => {
    const expected: readonly (readonly [ThemeName, string])[] = [
      ['classic', '#333333'],
      ['classic-dark', '#d3d3d3'],
      ['forest', '#000000'],
      ['neutral', '#666666'],
      ['base', '#0b0b0b'],
      ['redux', '#000000'],
      ['redux-color', '#000000'],
      ['redux-dark', '#cccccc'],
      ['redux-dark-color', '#cccccc'],
      ['neo', '#000000'],
      ['neo-dark', '#cccccc'],
      // D909: the new default and dark themes.
      ['default', '#1f2240'],
      ['dark', '#e8e9f7'],
    ];
    expect(expected.map(([t]) => t).sort()).toEqual([...THEME_NAMES].sort());
    for (const [theme, colour] of expected) {
      const m = deterministicApi({ theme, output: { cssVariables: false } });
      const tree = parseSvg((await m.render('arch', SOURCE)).svg);
      const edge = tree.find((n, t) => t.getAttr(n, 'class') === 'edge')[0]!;
      const arrow = tree.find((n, t) => t.getAttr(n, 'class') === 'arrow')[0]!;
      expect(hex(tree.getAttr(edge, 'stroke')), `${theme} edge`).toBe(colour);
      expect(hex(tree.getAttr(arrow, 'fill')), `${theme} arrow`).toBe(colour);
    }
  });
});
