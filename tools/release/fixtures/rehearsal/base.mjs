// Scenario "base": `@mermaid-js/mermaid-base` with only the flowchart package.
import assert from 'node:assert/strict';
import { flowchart } from '@mermaid-js/diagram-flowchart';
import { ascii } from '@mermaid-js/diagram-flowchart/ascii';
import mermaid, { createMermaid, MermaidError } from '@mermaid-js/mermaid-base';

const FLOW = 'flowchart LR\n  A[Start] --> B(End)';
await mermaid.registerPlugins([{ ...flowchart, ascii }]);

const { svg } = await mermaid.render('a', FLOW);
assert.match(svg, /^<svg[\s>]/);
const { text } = await mermaid.render('b', FLOW, { format: 'ascii' });
assert.match(text, /Start/);

const lazy = createMermaid();
await lazy.registerPlugins([
  { id: 'flowchart', loader: () => import('@mermaid-js/diagram-flowchart') },
]);
const { svg: lazySvg } = await lazy.render('l', FLOW);
assert.match(lazySvg, /^<svg[\s>]/);

await assert.rejects(
  createMermaid().render('c', FLOW),
  (e) => e instanceof MermaidError && e.code === 'UNSUPPORTED_DIAGRAM'
);

console.log(`base ok on node ${process.version}`);
