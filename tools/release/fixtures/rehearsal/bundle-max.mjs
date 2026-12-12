import mermaid from '@mermaid-js/mermaid-max';
const { svg } = await mermaid.render('a', 'flowchart LR\n  A --> B');
document.body.innerHTML = svg;
