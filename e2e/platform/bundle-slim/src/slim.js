// A slim app with eight lazy first-party diagrams (D587, D925): each diagram is drawn only when
// the test calls `window.renderType(id)`, so the test sees which chunks each render loads.
import mermaid from 'mermaid/slim';

const ready = mermaid.registerPlugins([
  { id: 'flowchart', loader: () => import('@mermaid-js/diagram-flowchart') },
  { id: 'class', loader: () => import('@mermaid-js/diagram-class') },
  { id: 'er', loader: () => import('@mermaid-js/diagram-er') },
  { id: 'sequence', loader: () => import('@mermaid-js/diagram-sequence') },
  { id: 'state', loader: () => import('@mermaid-js/diagram-state') },
  { id: 'pie', loader: () => import('@mermaid-js/diagram-pie') },
  { id: 'journey', loader: () => import('@mermaid-js/diagram-journey') },
  { id: 'timeline', loader: () => import('@mermaid-js/diagram-timeline') },
]);

const DIAGRAMS = {
  flowchart: 'flowchart LR\n  A --> B\n',
  class: 'classDiagram\n  class Animal\n  Animal <|-- Duck\n',
  er: 'erDiagram\n  CUSTOMER ||--o{ ORDER : places\n',
  sequence: 'sequenceDiagram\n  Alice->>Bob: Hello\n',
  state: 'stateDiagram-v2\n  [*] --> Still\n  Still --> [*]\n',
  pie: 'pie\n  "a": 1\n  "b": 2\n',
  journey: 'journey\n  title Day\n  section Work\n    Code: 5: Me\n',
  timeline: 'timeline\n  title History\n  2002 : LinkedIn\n',
};

window.renderType = async (id) => {
  await ready;
  const result = await mermaid.render(`d-${id}`, DIAGRAMS[id]);
  const holder = document.createElement('div');
  holder.id = id;
  holder.innerHTML = result.svg;
  document.getElementById('diagrams').append(holder);
  return result.diagramType;
};

ready.then(() => {
  document.getElementById('status').textContent = 'ready';
});
