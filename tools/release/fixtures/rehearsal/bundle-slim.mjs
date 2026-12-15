import mermaid from 'mermaid/slim';
import { flowchart } from '@mermaid-js/diagram-flowchart';

await mermaid.registerPlugins([flowchart]);
const { svg } = await mermaid.render('a', 'flowchart LR\n  A --> B');
document.body.innerHTML = svg;
