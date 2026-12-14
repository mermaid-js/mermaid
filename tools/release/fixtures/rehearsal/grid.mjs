// Scenario "layout-grid": `mermaid` + `@mermaid-js/layout-grid` registered on demand.
import assert from 'node:assert/strict';
import gridLayouts from '@mermaid-js/layout-grid';
import { createMermaid } from 'mermaid';

const GRID = `---
config:
  layout: grid
---
flowchart TD
  A --> B
  A --> C
  B --> D
  C --> D`;

const plain = createMermaid();
const fallback = await plain.render('g-fallback', GRID);
assert.match(fallback.svg, /^<svg[\s>]/);
assert.ok(
  fallback.warnings.some((w) => w.code === 'GRID_NOT_INSTALLED'),
  `expected GRID_NOT_INSTALLED warning, got ${JSON.stringify(fallback.warnings)}`
);

const withGrid = createMermaid();
withGrid.registerLayoutLoaders(gridLayouts);
const rendered = await withGrid.render('g-ok', GRID);
assert.match(rendered.svg, /^<svg[\s>]/);
assert.deepEqual(rendered.warnings, []);
assert.notEqual(rendered.svg, fallback.svg);

console.log(`grid ok on node ${process.version}`);
