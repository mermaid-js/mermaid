// The @mermaid-js/mermaid-max tier page (spec #1704, D908, D909): renders on demand when the
// test calls `window.renderDiagram(id, source)`, so the test observes which chunks load on
// initial page load, on a plain flowchart, and when max-only features (handDrawn, grid) run.
import mermaid from '@mermaid-js/mermaid-max';

window.renderDiagram = async (id, source) => {
  try {
    const result = await mermaid.render(`d-${id}`, source);
    const holder = document.createElement('div');
    holder.id = id;
    holder.innerHTML = result.svg;
    document.getElementById('diagrams').append(holder);
    return {
      type: result.diagramType,
      warnings: result.warnings.map((w) => w.code),
      svg: result.svg,
    };
  } catch (error) {
    return { error: error?.code ?? String(error) };
  }
};

document.getElementById('status').textContent = 'ready';
