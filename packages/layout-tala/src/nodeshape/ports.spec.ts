// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/nodeshape/shape_table_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/nodeshape/shape_table_test.go and
// `TestStepPortsFollowWedgeAtThreshold` of shape_test.go (d2 411e9ce52). Go's
// `MirroredPortIndices` tests come with #1478, which ports that method.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { Orientation } from '../geo/orientation.ts';
import { STEP_WEDGE_WIDTH } from '../shape/step.ts';
import { centerPortIndex, centerPortIndices, portIndices, snapPointPercentages } from './ports.ts';
import { newShape, setNumColumns } from './shape.ts';
import type { Shape } from './shape.ts';

function newTable(numColumns: number): Shape {
  const table = newShape('Table', { topLeft: undefined, width: 0, height: 0 }) as Shape;
  setNumColumns(table, numColumns);
  return table;
}

describe('shape ports', () => {
  it('give a table with rows one side port per row', () => {
    const points = snapPointPercentages(newTable(4));
    expect(points.map((side) => side.length)).toEqual([3, 4, 3, 4]);
    expect(points[1]?.map((p) => p.yPercentage)).toEqual([0.3, 0.5, 0.7, 0.9]);
    expect(points[3]?.map((p) => p.yPercentage)).toEqual([0.3, 0.5, 0.7, 0.9]);
  });

  it('give a table without rows one port on each side', () => {
    const points = snapPointPercentages(newTable(0));
    expect(points.map((side) => side.length)).toEqual([3, 1, 3, 1]);
    expect(points[1]?.[0]).toEqual({ xPercentage: 0, yPercentage: 0.5 });
    expect(points[3]?.[0]).toEqual({ xPercentage: 1, yPercentage: 0.5 });
  });

  it('give a table with rows no center ports', () => {
    const table = newTable(4);
    expect(centerPortIndices(table)).toEqual([]);
    for (const o of [Orientation.Top, Orientation.Left, Orientation.Bottom, Orientation.Right]) {
      expect(centerPortIndex(table, o)).toBe(-1);
    }
  });

  it('give a table without rows its four center ports', () => {
    const table = newTable(0);
    expect(centerPortIndices(table)).toEqual([1, 3, 5, 7]);
    expect(centerPortIndex(table, Orientation.Top)).toBe(1);
    expect(centerPortIndex(table, Orientation.Left)).toBe(3);
    expect(centerPortIndex(table, Orientation.Bottom)).toBe(5);
    expect(centerPortIndex(table, Orientation.Right)).toBe(7);
  });

  it('number the ports of a table side by side, per orientation', () => {
    const table = newTable(5);
    expect(portIndices(table, Orientation.Top)).toEqual([0, 1, 2]);
    expect(portIndices(table, Orientation.Left)).toEqual([3, 4, 5, 6, 7]);
    expect(portIndices(table, Orientation.Bottom)).toEqual([8, 9, 10]);
    expect(portIndices(table, Orientation.Right)).toEqual([11, 12, 13, 14, 15]);
    expect(portIndices(table, Orientation.TopLeft)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(portIndices(table, Orientation.TopRight)).toEqual([0, 1, 2, 11, 12, 13, 14, 15]);
    expect(portIndices(table, Orientation.BottomLeft)).toEqual([8, 9, 10, 3, 4, 5, 6, 7]);
    expect(portIndices(table, Orientation.BottomRight)).toEqual([8, 9, 10, 11, 12, 13, 14, 15]);
    expect(portIndices(table, Orientation.NONE)).toEqual([]);
  });

  it('number a table without rows: one header port on each side', () => {
    const table = newTable(0);
    expect(portIndices(table, Orientation.Top)).toEqual([0, 1, 2]);
    expect(portIndices(table, Orientation.Left)).toEqual([3]);
    expect(portIndices(table, Orientation.Bottom)).toEqual([4, 5, 6]);
    expect(portIndices(table, Orientation.Right)).toEqual([7]);
  });

  it('follow the wedge of a step at the threshold width', () => {
    const box = { topLeft: newPoint(0, 0), width: STEP_WEDGE_WIDTH, height: 60 };
    const ports = snapPointPercentages(newShape('Step', box) as Shape);
    expect(ports[0]?.[1]?.xPercentage).toBe(0.25);
    expect(ports[1]?.[1]?.xPercentage).toBe(0.5);
  });

  it('cut the fractions to three decimals, as D2 does', () => {
    const box = { topLeft: newPoint(0, 0), width: 114, height: 126 };
    const ports = snapPointPercentages(newShape('Step', box) as Shape);
    expect(ports[0]?.map((p) => p.xPercentage)).toEqual([0.173, 0.346, 0.519]);
    expect(ports[1]?.map((p) => p.xPercentage)).toEqual([0.153, 0.307, 0.153]);
  });
});
