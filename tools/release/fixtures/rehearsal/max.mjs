// Scenario "max": `npm install @mermaid-js/mermaid-max@v13-beta` with every tier plugin and layout.
import assert from 'node:assert/strict';
import max from '@mermaid-js/mermaid-max';
import plain from 'mermaid';

const PLAIN = 'flowchart TD\n  A --> B\n  A --> C\n  B --> D\n  C --> D';

const base = await max.render('m-plain', PLAIN);
assert.match(base.svg, /^<svg[\s>]/);
assert.deepEqual(base.warnings, []);

const hand = await max.render('m-hand', `---\nconfig:\n  look: handDrawn\n---\n${PLAIN}`);
assert.match(hand.svg, /^<svg[\s>]/);
assert.deepEqual(hand.warnings, []);
assert.notEqual(hand.svg, base.svg);

const math = await max.render('m-math', 'flowchart LR\n  A[$$E=mc^2$$] --> B');
assert.match(math.svg, /^<svg[\s>]/);
assert.deepEqual(math.warnings, []);
assert.ok(!math.svg.includes('$$E=mc^2$$'), 'math was not rendered');

const grid = await max.render('m-grid', `---\nconfig:\n  layout: grid\n---\n${PLAIN}`);
assert.match(grid.svg, /^<svg[\s>]/);
assert.deepEqual(grid.warnings, []);
assert.notEqual(grid.svg, base.svg);

const elk = await max.render('m-elk', `---\nconfig:\n  layout: elk\n---\n${PLAIN}`);
assert.match(elk.svg, /^<svg[\s>]/);
assert.deepEqual(elk.warnings, []);
assert.notEqual(elk.svg, base.svg);

const tidy = await max.render(
  'm-tidy',
  '---\nconfig:\n  layout: tidy-tree\n---\nflowchart TD\n  A --> B\n  A --> C\n  B --> D\n  B --> E'
);
assert.match(tidy.svg, /^<svg[\s>]/);
assert.deepEqual(tidy.warnings, []);

// HTML labels stay off by default, and plain `mermaid`'s default instance stays clean.
const htmlOff = await max.render('m-html', 'flowchart LR\n  A["Alpha <b>one</b>"] --> B');
assert.ok(!htmlOff.svg.includes('<foreignObject'), 'HTML labels should be off by default');
const plainGrid = await plain.render('p-grid', `---\nconfig:\n  layout: grid\n---\n${PLAIN}`);
assert.ok(
  plainGrid.warnings.some((w) => w.code === 'GRID_NOT_INSTALLED'),
  'importing mermaid-max modified mermaid default instance'
);

console.log(`max ok on node ${process.version}`);
