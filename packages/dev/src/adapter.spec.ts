import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderDiagram } from './adapter.ts';
import { FIXTURE_FOLDER_TYPES } from './fixture-discovery.ts';
import { galleryFixtures } from './fixtures.ts';
import { diagramManifests, handDrawnVerdict } from './manifests.ts';

/**
 * The `aria-roledescription` values a fixture folder's diagrams may carry: the id and the v12
 * types of each package that renders one of the folder's types (`flowchart` for
 * `flowchart-v2`, `classDiagram` for class), read from the manifests.
 */
function roleDescriptions(folder: string): Set<string> {
  const types = FIXTURE_FOLDER_TYPES[folder] ?? [];
  return new Set(
    diagramManifests().flatMap((m) =>
      m.types.some((t) => types.includes(t)) ? [m.id, ...m.types] : []
    )
  );
}

describe('renderDiagram (the page adapter)', () => {
  it.each(galleryFixtures().map((f) => [f.path, f.source]))(
    'renders %s without warnings',
    async (path, source) => {
      const { svg, warnings } = await renderDiagram(source);
      expect(warnings).toEqual([]);
      const role = /^<svg [^>]*aria-roledescription="([^"]+)"/.exec(svg)?.[1];
      expect([...roleDescriptions(path.split('/')[0]!)]).toContain(role);
    }
  );

  it('lets the integrator theme apply when the fixture sets none', async () => {
    const text = 'flowchart LR\n  A --> B';
    const light = await renderDiagram(text, { config: { theme: 'classic' } });
    const dark = await renderDiagram(text, { config: { theme: 'classic-dark' } });
    expect(light.svg).not.toEqual(dark.svg);
  });

  it('writes literal colours with cssVariables: false', async () => {
    const { svg } = await renderDiagram('flowchart LR\n  A --> B', { cssVariables: false });
    expect(svg).not.toContain('var(--');
  });

  it('lays out ELK names with @mermaid-js/layout-elk, as an installed plugin would (D171)', async () => {
    const text = 'flowchart LR\n  A --> B\n  A --> C\n  B --> D\n  C --> D';
    const elk = await renderDiagram(`---\nconfig:\n  layout: elk\n---\n${text}`);
    expect(elk.warnings).toEqual([]);
    expect(elk.svg).not.toEqual((await renderDiagram(text)).svg);
  });

  it('lays out layout: grid with @mermaid-js/layout-grid (#1711)', async () => {
    const text = 'flowchart LR\n  A@{ row: 2, column: 1 } --> B@{ row: 1, column: 1 }';
    const grid = await renderDiagram(`---\nconfig:\n  layout: grid\n---\n${text}`);
    expect(grid.warnings).toEqual([]);
    expect(grid.svg).not.toEqual((await renderDiagram(text)).svg);
  });

  it('lays out layout: tala with @mermaid-js/layout-tala (D783)', async () => {
    const text = 'flowchart LR\n  A --> B\n  A --> C\n  B --> D\n  C --> D';
    const tala = await renderDiagram(`---\nconfig:\n  layout: tala\n---\n${text}`);
    expect(tala.warnings).toEqual([]);
    expect(tala.svg).not.toEqual((await renderDiagram(text)).svg);
  });

  it('lays out layout: tidy-tree with @mermaid-js/layout-tidy-tree on flowchart and mindmap (D888)', async () => {
    const flow = 'flowchart TB\n  A --> B\n  A --> C\n  B --> D\n  B --> E\n  C --> F';
    const tidyFlow = await renderDiagram(`---\nconfig:\n  layout: tidy-tree\n---\n${flow}`);
    expect(tidyFlow.warnings).toEqual([]);
    expect(tidyFlow.svg).not.toEqual((await renderDiagram(flow)).svg);

    const mind = [
      'mindmap',
      '  root((Root))',
      '    A',
      '      A1',
      '        A1a',
      '        A1b',
      '        A1c',
      '    B',
      '      B1',
      '    C',
      '      C1',
      '        C1a',
      '        C1b',
      '        C1c',
      '    D',
      '      D1',
    ].join('\n');
    const tidyMind = await renderDiagram(`---\nconfig:\n  layout: tidy-tree\n---\n${mind}`);
    const defaultMind = await renderDiagram(mind);
    const coseMind = await renderDiagram(`---\nconfig:\n  layout: cose-bilkent\n---\n${mind}`);
    expect(tidyMind.warnings).toEqual([]);
    expect(defaultMind.warnings).toEqual([]);
    expect(coseMind.warnings).toEqual([]);
    expect(tidyMind.svg).not.toEqual(defaultMind.svg);
    expect(coseMind.svg).toEqual(defaultMind.svg);
  });

  it.each([
    'baseline/layout/tidy-tree-alias.mmd',
    'pr-check/1-tidy-tree-should-render-a-simple-mindmap-without-children.mmd',
    'pr-check/2-tidy-tree-should-render-a-simple-mindmap.mmd',
    'pr-check/3-tidy-tree-should-render-a-mindmap-with-different-shapes.mmd',
    'pr-check/4-tidy-tree-should-render-a-mindmap-with-children.mmd',
    'pr-check/5-tidy-tree-should-keep-root-edges-connected-to-a-rectangular-root-issue-7572.mmd',
  ])('renders existing tidy-tree mindmap fixture %s with zero warnings (D888)', async (path) => {
    const source = readFileSync(
      new URL(`../../../e2e/diagrams/mindmap/${path}`, import.meta.url),
      'utf8'
    );
    const { svg, warnings } = await renderDiagram(source);
    expect(warnings).toEqual([]);
    expect(svg).toContain('aria-roledescription="mindmap"');
  });

  // The corpus's icon shapes (I4 #326), with the pages' static packs (`icon-packs.ts`).
  it.each([
    ['pr-check/5-icon-shape-bundled.mmd', 1],
    [
      'visual-check/should-render-single-aws-icon-with-rect-elements-without-unintended-opacity.mmd',
      1,
    ],
    ['visual-check/should-render-multiple-aws-icons-with-rect-elements-in-a-flowchart.mmd', 3],
    ['visual-check/should-render-aws-icons-with-labels-and-rect-elements.mmd', 3],
  ])('draws the glyphs of flowchart/%s with the icons extension', async (path, glyphs) => {
    const source = readFileSync(
      new URL(`../../../e2e/diagrams/flowchart/${path}`, import.meta.url),
      'utf8'
    );
    const { svg, warnings } = await renderDiagram(source);
    expect(warnings).toEqual([]);
    expect(
      svg.match(/<g transform="translate\([^)]*\)"(?: color="[^"]*")?><g transform="/g)
    ).toHaveLength(glyphs);
  });

  // The corpus's mindmap `::icon()` references (#328, D297) and the icon baselines, with the
  // pages' static packs: every icon a glyph, none shown as written, no warning.
  it.each([
    ['nightly-check/all-shapes-with-mdi-fire-icon.mmd', 8],
    ['nightly-check/branches-with-shapes-and-labels.mmd', 2],
    ['nightly-check/bang-and-cloud-shape.mmd', 3],
    ['nightly-check/a-root-with-an-icon.mmd', 1],
    ['pr-check/3-tidy-tree-should-render-a-mindmap-with-different-shapes.mmd', 1],
    ['baseline/icons/default.mmd', 8],
    ['baseline/icons/redux.mmd', 8],
    ['baseline/icons/neo.mmd', 8],
    ['baseline/icons/neo-dark.mmd', 8],
  ])('draws the glyphs of mindmap/%s with the icons extension', async (path, glyphs) => {
    const source = readFileSync(
      new URL(`../../../e2e/diagrams/mindmap/${path}`, import.meta.url),
      'utf8'
    );
    const { svg, warnings } = await renderDiagram(source);
    expect(warnings).toEqual([]);
    expect(svg).not.toMatch(/<text class="mindmap-icon"/);
    expect(
      svg.match(
        /<g class="mindmap-icon" transform="translate\([^)]*\)"><g transform="[^"]*" color="[^"]*">/g
      )
    ).toHaveLength(glyphs);
  });

  it('sketches `look: handDrawn` with @mermaid-js/plugin-hand-drawn, as an installed plugin would (D300)', async () => {
    const text = 'flowchart LR\n  A --> B';
    const sketched = await renderDiagram(`---\nconfig:\n  look: handDrawn\n---\n${text}`);
    expect(sketched.warnings).toEqual([]);
    expect(sketched.svg).not.toMatch(/<rect /);
    expect((await renderDiagram(text)).svg).toMatch(/<rect /);
  });

  it('has a hand-drawn baseline per diagram type the plugin sketches (per shape for mindmap), in each theme family (D307)', () => {
    const handDrawn = galleryFixtures()
      .filter((f) => f.path.split('/')[1] === 'handdrawn')
      .map((f) => [
        f.path,
        /^ {2}theme: (\S+)$/m.exec(f.source)?.[1],
        f.source.includes('look: handDrawn'),
      ]);
    // The classic family's fixture keeps its file name, `default.mmd`; its theme is `classic`.
    const families = [
      ['default', 'classic'],
      ['neo-dark', 'neo-dark'],
      ['neo', 'neo'],
      ['redux', 'redux'],
    ];
    const each = (prefix: string) =>
      families.map(([file, theme]) => [`${prefix}/${file}.mmd`, theme, true]);
    // Mindmap has one per node shape, plus its edges (H4, #344).
    const mindmap = ['bang', 'circle', 'cloud', 'default', 'edges', 'hexagon', 'rounded', 'square'];
    // The gallery folders of the types the plugin sketches: their `hand-drawn.txt` says so.
    const sketched = [...new Set(galleryFixtures().map((f) => f.path.split('/')[0]!))].filter(
      (folder) => handDrawnVerdict(folder) === 'sketched'
    );
    expect(sketched).toContain('flowchart');
    expect(handDrawn).toEqual(
      sketched.flatMap((folder) =>
        folder === 'mindmap'
          ? mindmap.flatMap((shape) => each(`mindmap/handdrawn/${shape}`))
          : each(`${folder}/handdrawn`)
      )
    );
  });

  it('measures redux themes with the Recursive table so deterministic e2e matches Recursive Variable (D929)', async () => {
    const reduxFixture = readFileSync(
      new URL(
        '../../../e2e/diagrams/class-diagram/baseline/icons/label-icons-redux.mmd',
        import.meta.url
      ),
      'utf8'
    );
    const noteWidth = (svg: string): number => {
      const m = /<g class="node note"[^>]*><rect[^>]* width="([\d.]+)"/.exec(svg);
      if (!m) throw new Error('no class note rect');
      return Number(m[1]);
    };
    const withRecursive = await renderDiagram(reduxFixture);
    const withArimoOnly = await renderDiagram(reduxFixture, { config: { fontTables: [] } });
    expect(withRecursive.warnings).toEqual([]);
    expect(noteWidth(withRecursive.svg)).toBeGreaterThan(noteWidth(withArimoOnly.svg) + 8);

    // Non-redux themes keep the Arimo stack and are unaffected by the Recursive table.
    const defaultDiagram = '---\nconfig:\n  theme: default\n---\nflowchart LR\n  A[tested] --> B';
    expect((await renderDiagram(defaultDiagram)).svg).toEqual(
      (await renderDiagram(defaultDiagram, { config: { fontTables: [] } })).svg
    );
  });
});
