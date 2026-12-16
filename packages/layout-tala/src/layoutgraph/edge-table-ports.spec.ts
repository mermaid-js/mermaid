// Mermaid's own code, under the MIT License: see the NOTICE file.

// Go has no direct test of facingTablePorts; values are worked out from edge.go and table.go
// (d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { facingTablePorts } from './edge-table-ports.ts';
import { newEdge } from './edge.ts';
import { newNode, setNodeNumColumns, setShape } from './node.ts';
import type { Node } from './node.ts';

function table(id: number, x: number, y: number): Node {
  const n = newNode(id, 100, 80);
  n.topLeft = { x, y };
  setShape(n, 'Table');
  setNodeNumColumns(n, 3);
  return n;
}

describe('facingTablePorts', () => {
  it('has no ports without a table column', () => {
    const e = newEdge(table(1, 0, 0), table(2, 300, 0));
    expect(facingTablePorts(e, undefined, undefined).orientation).toBe(Orientation.NONE);
    expect(facingTablePorts(e, undefined, undefined).hasFrom).toBe(false);
  });

  it('joins the right side of the left table to the left side of the right one', () => {
    const e = newEdge(table(1, 0, 0), table(2, 300, 0));
    e.fromTableColumnIndex = 0;
    e.toTableColumnIndex = 2;
    const ports = facingTablePorts(e, undefined, undefined);
    expect(ports.orientation).toBe(Orientation.Left);
    expect(ports.hasFrom && ports.hasTo).toBe(true);
    expect(ports.from).toEqual({ x: 100, y: 30 });
    expect(ports.to).toEqual({ x: 300, y: 70 });
  });

  it('mirrors when the first table is on the right', () => {
    const e = newEdge(table(1, 300, 0), table(2, 0, 0));
    e.fromTableColumnIndex = 1;
    e.toTableColumnIndex = 1;
    const ports = facingTablePorts(e, undefined, undefined);
    expect(ports.orientation).toBe(Orientation.Right);
    expect(ports.from).toEqual({ x: 300, y: 50 });
    expect(ports.to).toEqual({ x: 100, y: 50 });
  });

  it('has only the end that has a column', () => {
    const e = newEdge(table(1, 0, 0), table(2, 300, 0));
    e.fromTableColumnIndex = 0;
    const ports = facingTablePorts(e, undefined, undefined);
    expect(ports.hasFrom).toBe(true);
    expect(ports.hasTo).toBe(false);
  });

  it('has no ports when the tables are above each other', () => {
    const e = newEdge(table(1, 0, 0), table(2, 0, 300));
    e.fromTableColumnIndex = 0;
    e.toTableColumnIndex = 0;
    const ports = facingTablePorts(e, undefined, undefined);
    expect(ports.orientation).toBe(Orientation.NONE);
    expect(ports.hasFrom || ports.hasTo).toBe(false);
  });

  it('uses the abducted ends in place of the edge ends', () => {
    const e = newEdge(table(1, 0, 0), table(2, 300, 0));
    e.fromTableColumnIndex = 0;
    e.toTableColumnIndex = 0;
    const other = table(3, 0, 500);
    const ports = facingTablePorts(e, undefined, other);
    // table 1 sits above table 3, so the tables face no side
    expect(ports.orientation).toBe(Orientation.NONE);
  });

  it("falls back to the side's n-th snap point on a node that is not a table", () => {
    const plain = newNode(9, 10, 10);
    plain.topLeft = { x: 300, y: 0 };
    const e = newEdge(table(1, 0, 0), plain);
    e.toTableColumnIndex = 0;
    // The left side's first port is a quarter of the way down: Go rounds 2.5 to 3.
    expect(facingTablePorts(e, undefined, undefined).to).toEqual({ x: 300, y: 3 });
    e.toTableColumnIndex = 2;
    expect(facingTablePorts(e, undefined, undefined).to).toEqual({ x: 300, y: 8 });
    // Beyond the side's three ports, Go's index panics.
    e.toTableColumnIndex = 3;
    expect(() => facingTablePorts(e, undefined, undefined)).toThrow(GoPanic);
  });
});
