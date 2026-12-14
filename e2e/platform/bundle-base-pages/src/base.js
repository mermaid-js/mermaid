// The @mermaid-js/mermaid-base tier page (spec #1704, D910, D925): one diagram registered lazily
// through `mermaid.registerPlugins()`. Every diagram is drawn only when the test calls
// `window.renderDiagram(id, source)`, so the test sees which chunks each render loads.
import mermaid from '@mermaid-js/mermaid-base';

const ready = mermaid.registerPlugins([
  { id: 'flowchart', loader: () => import('@mermaid-js/diagram-flowchart') },
]);

window.renderDiagram = async (id, source) => {
  await ready;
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

ready.then(() => {
  document.getElementById('status').textContent = 'ready';
});
