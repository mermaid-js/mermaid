import { describe, expect, it } from 'vitest';
import { loadDiagramOptions } from '../diagramOptionsLoader.js';
import { loadPackagePeers } from '../packagePeersLoader.js';
import { features } from './setupOptions.js';
import { createSnippet, installCommand, type Setup } from './setupSnippet.js';

const diagrams = loadDiagramOptions();
const peers = loadPackagePeers();

const standard: Setup = {
  max: false,
  node: false,
  ascii: false,
  layout: '',
  diagrams: [],
  plugins: [],
};
const source = 'flowchart LR\n  A --> B';

describe('Mermaid installation examples', () => {
  it('keeps the HTML container instruction with the browser example', () => {
    expect(installCommand('npm', standard)).toBe('npm install mermaid');
    const code = createSnippet(standard, source);
    expect(code).toContain('<div id="diagram"></div>');
    expect(code).toContain("document.getElementById('diagram')");
    expect(code).toContain('await mermaid.mount(el, source).ready');
    const node = createSnippet({ ...standard, node: true }, source);
    expect(node).toContain('createMermaid()');
    expect(node).toContain('const { svg }');
    expect(node).not.toContain('document.');
  });

  it('installs the Font Awesome pack once with Max and uses its built-in plugins', () => {
    const options = { ...standard, max: true, plugins: [...features] };
    expect(installCommand('pnpm', options)).toBe(
      'pnpm add @mermaid-js/mermaid-max @iconify-json/fa6-solid'
    );
    const code = createSnippet(options, source);
    expect(code).toContain("import('@iconify-json/fa6-solid')");
    expect(code).not.toContain('registerPlugins');
    // `look` is removed in v13 (D153): the plugin's own key turns the sketch on.
    expect(code).toContain('handDrawn: true');
    expect(code).not.toContain('look:');
    expect(code).toContain('htmlLabels: true');
  });

  it('keeps multiple layout packages while using a single example layout', () => {
    const options = {
      ...standard,
      layout: 'elk',
      plugins: features.filter((f) => f.kind === 'layout'),
    };
    expect(installCommand('bun', options)).toBe(
      'bun add mermaid @mermaid-js/layout-elk @mermaid-js/layout-grid @mermaid-js/layout-tidy-tree'
    );
    const code = createSnippet(options, source);
    expect(code).toContain('registerPlugins([elkLayouts, gridLayouts, tidyTreeLayouts])');
    expect(code).toContain("layout: 'elk'");
  });

  it('changes the custom renderer for text without changing the install command', () => {
    // Every diagram type has a text renderer today (D931), so one without is made up here.
    const svgOnly = { ...diagrams.find((d) => d.id === 'quadrantChart')!, supportsAscii: false };
    const options = {
      ...standard,
      diagrams: [diagrams.find((d) => d.id === 'flowchart')!, svgOnly],
    };
    const ascii = { ...options, ascii: true };
    expect(installCommand('npm', ascii)).toBe(installCommand('npm', options));
    const svg = createSnippet(options, source);
    expect(svg).toContain("import mermaid from '@mermaid-js/mermaid-base'");
    expect(svg).toContain(
      "{ id: 'flowchart', loader: () => import('@mermaid-js/diagram-flowchart') }"
    );
    expect(svg).toContain('await mermaid.registerPlugins([');
    expect(svg).not.toContain('createMermaid');
    const code = createSnippet(ascii, source);
    expect(code).toContain('{ ...flowchart, ascii: flowchartAscii }');
    expect(code).toContain('@mermaid-js/diagram-flowchart/ascii');
    expect(code).not.toContain('@mermaid-js/diagram-quadrant/ascii');
    expect(code).toContain("format: 'ascii'");
    expect(code).not.toContain('document.');
  });

  it('adds the peers Yarn does not install by itself', () => {
    const custom = { ...standard, diagrams: diagrams.filter((d) => d.id === 'flowchart') };
    expect(installCommand('yarn', custom, peers)).toBe(
      'yarn add @mermaid-js/mermaid-base @mermaid-js/diagram-flowchart @mermaid-js/core @mermaid-js/shared'
    );
    const withElk = { ...standard, plugins: features.filter((f) => f.id === 'layout-elk') };
    expect(installCommand('yarn', withElk, peers)).toBe(
      'yarn add mermaid @mermaid-js/layout-elk @mermaid-js/core'
    );
    expect(installCommand('yarn', standard, peers)).toBe('yarn add mermaid');
    // npm, pnpm and bun install peers themselves.
    expect(installCommand('npm', custom, peers)).toBe(
      'npm install @mermaid-js/mermaid-base @mermaid-js/diagram-flowchart'
    );
  });

  it('keeps diagram text literal inside the generated template string', () => {
    const code = createSnippet(standard, 'A["`price ${amount}`"]');
    expect(code).toContain('A["\\`price \\${amount}\\`"]');
  });
});
