// Mermaid's own code, under the MIT License: see the NOTICE file.

// Go tests these through callers; the cases are worked out from edge.go and hierarchy_access.go
// (d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import {
  directedEndpoints,
  hasLargeArrowheadLabel,
  hasSourceArrow,
  hasTableColumn,
  hasTargetArrow,
  isBetweenTableColumns,
  isDirected,
} from './edge-arrows.ts';
import { newEdge } from './edge.ts';
import { newNode } from './node.ts';

function edge() {
  return newEdge(newNode(1, 1, 1), newNode(2, 1, 1));
}
const label = (text: string) => ({ text, position: 0, width: 1, height: 1, positionFixed: false });

describe('arrowheads', () => {
  it('treats the empty string and none as no arrow', () => {
    const e = edge();
    expect(hasSourceArrow(e) || hasTargetArrow(e)).toBe(false);
    e.targetArrowhead = 'none';
    expect(hasTargetArrow(e)).toBe(false);
    e.targetArrowhead = 'triangle';
    expect(hasTargetArrow(e)).toBe(true);
    expect(isDirected(e)).toBe(true);
    e.sourceArrowhead = 'triangle';
    expect(isDirected(e)).toBe(false);
  });

  it('gives the semantic ends of a directed edge', () => {
    const e = edge();
    expect(directedEndpoints(e)).toBeUndefined();
    e.targetArrowhead = 'triangle';
    expect(directedEndpoints(e)).toEqual({ from: e.from, to: e.to });
    e.targetArrowhead = 'none';
    e.sourceArrowhead = 'triangle';
    expect(directedEndpoints(e)).toEqual({ from: e.to, to: e.from });
  });
});

describe('table columns', () => {
  it('knows one and both ends', () => {
    const e = edge();
    expect(hasTableColumn(e)).toBe(false);
    e.fromTableColumnIndex = 0;
    expect(hasTableColumn(e)).toBe(true);
    expect(isBetweenTableColumns(e)).toBe(false);
    e.toTableColumnIndex = 1;
    expect(isBetweenTableColumns(e)).toBe(true);
  });
});

describe('hasLargeArrowheadLabel', () => {
  it('counts bytes, more than three', () => {
    const e = edge();
    expect(hasLargeArrowheadLabel(e)).toBe(false);
    e.sourceArrowheadLabel = label('abc');
    expect(hasLargeArrowheadLabel(e)).toBe(false);
    e.sourceArrowheadLabel = label('abcd');
    expect(hasLargeArrowheadLabel(e)).toBe(true);
    // two characters, four bytes
    e.sourceArrowheadLabel = label('éé');
    expect(hasLargeArrowheadLabel(e)).toBe(true);
    e.sourceArrowheadLabel = undefined;
    e.targetArrowheadLabel = label('abcd');
    expect(hasLargeArrowheadLabel(e)).toBe(true);
  });
});
