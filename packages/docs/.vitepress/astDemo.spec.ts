import { describe, expect, it } from 'vitest';
import {
  astFamily,
  astIdAtCursor,
  astIdsAt,
  astRangeOf,
  astRows,
  drawnIds,
  snippet,
  visibleRows,
  type AstTree,
} from './astDemo.js';

const SOURCE = 'flowchart LR\n  A[Write docs] -->|ship| B(Readers)\n  A --> C{Happy?}';

const node = (id: string, type: string, start: number, end: number, children: AstTree[] = []) => ({
  id,
  type,
  range: { start, end },
  children,
});

// What v13 parses SOURCE into, trimmed to the fields the pane sends.
const TREE: AstTree = node('doc', 'Document', 0, 67, [
  node('header:1', 'Header', 0, 12),
  node('chain:1', 'Chain', 15, 49, [
    node('n:A', 'Node', 15, 28),
    node('n:B', 'Node', 39, 49),
    node('e:A>B', 'Edge', 15, 49),
  ]),
  node('chain:2', 'Chain', 52, 67, [
    node('n:A@2', 'Node', 52, 53),
    node('n:C', 'Node', 58, 67),
    node('e:A>C', 'Edge', 52, 67),
  ]),
]);

describe('AST demo helpers', () => {
  it('lists the nodes below the root in source order, with depth and text', () => {
    const rows = astRows(TREE, SOURCE);
    expect(rows.map((row) => [row.id, row.depth])).toEqual([
      ['header:1', 0],
      ['chain:1', 0],
      ['n:A', 1],
      ['n:B', 1],
      ['e:A>B', 1],
      ['chain:2', 0],
      ['n:A@2', 1],
      ['n:C', 1],
      ['e:A>C', 1],
    ]);
    expect(rows[2]!.text).toBe('A[Write docs]');
    expect(astRows(undefined, SOURCE)).toEqual([]);
  });

  it('finds the ids around an offset, innermost first', () => {
    expect(astIdsAt(TREE, SOURCE.indexOf('Readers'))).toEqual(['n:B', 'e:A>B', 'chain:1']);
    expect(astIdsAt(TREE, SOURCE.indexOf('ship'))).toEqual(['e:A>B', 'chain:1']);
    expect(astIdsAt(TREE, SOURCE.lastIndexOf('A -->'))).toEqual(['n:A@2', 'e:A>C', 'chain:2']);
    expect(astIdsAt(TREE, 13)).toEqual([]);
  });

  it('folds whole branches and keeps the next sibling visible', () => {
    const rows = astRows(TREE, SOURCE);
    expect(rows.filter((row) => row.branch).map((row) => row.id)).toEqual(['chain:1', 'chain:2']);
    const folded = visibleRows(rows, new Set(['chain:1']));
    expect(folded.map((row) => row.id)).toEqual([
      'header:1',
      'chain:1',
      'chain:2',
      'n:A@2',
      'n:C',
      'e:A>C',
    ]);
    expect(visibleRows(rows, new Set())).toEqual(rows);
  });

  it('follows the nearest drawn element while preserving the source mention', () => {
    const drawn = new Set(['n:A', 'e:A>B']);
    expect(astIdAtCursor(TREE, SOURCE.indexOf('Readers'), drawn)).toBe('e:A>B');
    expect(astIdAtCursor(TREE, SOURCE.lastIndexOf('A -->'), drawn)).toBe('n:A@2');
    expect(astIdAtCursor(TREE, 0, drawn)).toBe('header:1');
    expect(astIdAtCursor(TREE, 13, drawn)).toBeNull();
  });

  it('finds the range of an id', () => {
    expect(astRangeOf(TREE, 'n:B')).toEqual({ from: 39, to: 49 });
    expect(astRangeOf(TREE, 'n:missing')).toBeNull();
  });

  it('finds the nodes above and below an id', () => {
    expect(astFamily(TREE, 'n:B')).toEqual({ ancestors: ['chain:1'], descendants: [] });
    expect(astFamily(TREE, 'chain:2')).toEqual({
      ancestors: [],
      descendants: ['n:A@2', 'n:C', 'e:A>C'],
    });
    expect(astFamily(TREE, 'n:missing')).toEqual({ ancestors: [], descendants: [] });
    expect(astFamily(undefined, 'n:B')).toEqual({ ancestors: [], descendants: [] });
  });

  it('looks for a repeated mention as it is, then as the node that is drawn', () => {
    expect(drawnIds(['n:A@2', 'e:A>C', 'n:A'])).toEqual(['n:A@2', 'n:A', 'e:A>C']);
    expect(drawnIds(['title@2'])).toEqual(['title@2', 'title']);
    expect(drawnIds(['n:a%40b'])).toEqual(['n:a%40b']);
  });

  it('puts a snippet on one line and shortens it', () => {
    expect(snippet('A -->\n  B')).toBe('A --> ⏎ B');
    expect(snippet('x'.repeat(40), 10)).toBe(`${'x'.repeat(9)}…`);
  });
});
