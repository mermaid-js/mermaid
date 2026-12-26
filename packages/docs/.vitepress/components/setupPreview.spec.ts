import { describe, expect, it } from 'vitest';
import { loadDiagramOptions } from '../diagramOptionsLoader.js';
import { renderSetup } from './setupPreview.js';
import type { Setup } from './setupSnippet.js';

const diagrams = loadDiagramOptions();
const only = (id: string) => diagrams.filter((d) => d.id === id);

const standard: Setup = {
  max: false,
  node: false,
  ascii: false,
  layout: '',
  diagrams: [],
  plugins: [],
};
const swimlane = [
  'swimlane-beta LR',
  '  subgraph Customer',
  '    Pay[Pay]',
  '  end',
  '  subgraph Warehouse',
  '    Ship[Ship order]',
  '  end',
  '  Pay --> Ship',
].join('\n');

/** The preview has to draw what the copied setup draws, so it runs the tier that was picked. */
describe('the setup preview', () => {
  it('draws swimlane lanes with Standard', async () => {
    const { svg, warnings } = await renderSetup(swimlane, standard, false);
    expect(svg).toContain('<svg');
    expect(warnings).not.toContain('SWIMLANE_LANES_NOT_DRAWN');
  });

  it('shows that Custom with Flowchart draws a swimlane without its lanes', async () => {
    const custom = { ...standard, diagrams: only('flowchart') };
    const { warnings } = await renderSetup(swimlane, custom, false);
    expect(warnings).toContain('SWIMLANE_LANES_NOT_DRAWN');
  });

  it('draws only the diagram types Custom registers', async () => {
    const custom = { ...standard, diagrams: only('pie') };
    await expect(renderSetup('pie\n  "Ready" : 1', custom, false)).resolves.toMatchObject({
      svg: expect.stringContaining('<svg') as string,
    });
    await expect(renderSetup('flowchart LR\n  A --> B', custom, false)).rejects.toThrow();
  });

  it('renders text with the registered text renderer', async () => {
    const custom = { ...standard, ascii: true, diagrams: only('flowchart') };
    const { text } = await renderSetup('flowchart LR\n  A --> B', custom, false);
    expect(text).toContain('A');
  });
});
