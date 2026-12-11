// Mermaid's own code, under the MIT License: see the NOTICE file.

// nodeshape.TableColumnPortValue (table.go, d2 411e9ce52). Go's tests cover the snap points,
// which come with #1478; the values here are worked out from the Go code.
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import type { Box } from '../geo/box.ts';
import { newShape, setNumColumns } from './shape.ts';
import type { Shape } from './shape.ts';
import { tableColumnPortValue } from './table.ts';

/** A shape of `type` whose box is `width` by `height` at (`x`, `y`). */
function shapeAt(type: string, x: number, y: number, width: number, height: number): Shape {
  const box: Box = { topLeft: { x, y }, width, height };
  return newShape(type, box) as Shape;
}

function table(numColumns: number): { shape: Shape } {
  const shape = shapeAt('Table', 10, 20, 100, 80);
  setNumColumns(shape, numColumns);
  return { shape };
}

describe('tableColumnPortValue', () => {
  it('is the middle of the side when the table has no rows', () => {
    const node = table(0);
    expect(tableColumnPortValue(node.shape, Orientation.Left, 0)).toEqual({ x: 10, y: 60 });
    expect(tableColumnPortValue(node.shape, Orientation.Right, 0)).toEqual({ x: 110, y: 60 });
  });

  it('puts each row below the header, a row of height 1/(n+1) apart', () => {
    const node = table(3);
    // rows at 0.375, 0.625, 0.875 of 80
    expect(tableColumnPortValue(node.shape, Orientation.Right, 0)).toEqual({ x: 110, y: 50 });
    expect(tableColumnPortValue(node.shape, Orientation.Left, 1)).toEqual({ x: 10, y: 70 });
    expect(tableColumnPortValue(node.shape, Orientation.Left, 2)).toEqual({ x: 10, y: 90 });
  });

  it('has no port for other sides or other shapes', () => {
    const node = table(2);
    expect(tableColumnPortValue(node.shape, Orientation.Top, 0)).toBeUndefined();
    const plain = shapeAt('', 0, 0, 10, 10);
    expect(tableColumnPortValue(plain, Orientation.Left, 0)).toBeUndefined();
  });

  it('throws for a column outside the rows', () => {
    expect(() => tableColumnPortValue(table(2).shape, Orientation.Left, 2)).toThrow(
      /column port index out of range/
    );
    expect(() => tableColumnPortValue(table(2).shape, Orientation.Left, -1)).toThrow(
      /column port index out of range/
    );
    expect(() => tableColumnPortValue(table(0).shape, Orientation.Left, 1)).toThrow(
      /column port index out of range/
    );
  });
});
