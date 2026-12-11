// The @mermaid-js/mermaid-base tier page (spec #1704, D909): one diagram passed as a lazy loader
// to createMermaid({ diagrams }). Every diagram is drawn only when the test calls
// `window.renderDiagram(id, source)`, so the test sees which chunks each render loads.
import { createMermaid } from '@mermaid-js/mermaid-base';

const mermaid = createMermaid({
  diagrams: {
    flowchart: () => import('@mermaid-js/diagram-flowchart'),
  },
});

window.renderDiagram = async (id, source) => {
  try {
    const result = await mermaid.render(`d-${id}`, source);
    const holder = document.createElement('div');
    holder.id = id;
    holder.innerHTML = result.svg;
    document.getElementById('diagrams').append(holder);
    return { type: result.diagramType, warnings: result.warnings.map((w) => w.code) };
  } catch (error) {
    return { error: error?.code ?? String(error) };
  }
};

document.getElementById('status').textContent = 'ready';
