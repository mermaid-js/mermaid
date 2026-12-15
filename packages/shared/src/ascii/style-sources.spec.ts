import { expect, it } from 'vitest';
import { checkStyle } from '@mermaid-js/core/svg';
import { styleSources } from './style-sources.ts';

it('indexes declarations in nested AST children in document order', () => {
  const range = { start: 0, end: 1 };
  const nested = {
    id: 'style:1',
    type: 'Style',
    range,
    styleSource: { targets: ['X'], declarations: ['stroke-width:3px'] },
  };
  const root = {
    id: 'root',
    type: 'Document',
    range,
    children: [{ id: 'group', type: 'Boundary', range, children: [nested] }],
  };
  const sources = styleSources(root, 'replace');
  expect(sources('node:X', 'X', [], checkStyle(['stroke-width:3px']))).toEqual([
    'node:X',
    'style:1',
  ]);
});
