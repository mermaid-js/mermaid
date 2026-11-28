// Go has no direct test of Nodes.BoundingBox; these values are worked out from node.go
// (boundingBoxValues, modifierElementAdjustments), without the outside label part (#1478).
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import {
  modifierElementAdjustments,
  nodeBoundingBoxValues,
  nodesBoundingBox,
} from './nodes-bounds.ts';
import { newNode, setShape } from './node.ts';

function at(id: number, x: number, y: number, w: number, h: number) {
  const n = newNode(id, w, h);
  n.topLeft = { x, y };
  return n;
}

describe('nodesBoundingBox', () => {
  it('is the infinite inverted box for no nodes', () => {
    expect(nodesBoundingBox([])).toEqual({
      tl: { x: -Infinity, y: -Infinity },
      br: { x: Infinity, y: Infinity },
    });
  });

  it('is undefined when a node has no position', () => {
    expect(nodesBoundingBox([at(1, 0, 0, 1, 1), newNode(2, 1, 1)])).toBeUndefined();
  });

  it('spans the nodes and rounds the far corner', () => {
    const box = nodesBoundingBox([at(1, 0, 0, 10, 10), at(2, 20.5, 30, 10.2, 5)]);
    expect(box).toEqual({ tl: { x: 0, y: 0 }, br: { x: 31, y: 35 } });
  });

  it('adds loop offsets on each side', () => {
    const n = at(1, 100, 100, 10, 10);
    n.loopOffsets = new Map([
      [Orientation.Left, 3],
      [Orientation.Top, 4],
      [Orientation.Right, 5],
      [Orientation.Bottom, 6],
    ]);
    expect(nodeBoundingBoxValues(n, true)).toEqual({
      tl: { x: 97, y: 96 },
      br: { x: 115, y: 116 },
    });
  });

  it('adds the faces of 3D and multiple nodes', () => {
    const threeD = at(1, 0, 0, 10, 10);
    threeD.is3D = true;
    expect(modifierElementAdjustments(threeD)).toEqual({ dx: 15, dy: 15 });
    expect(nodeBoundingBoxValues(threeD, true)).toEqual({
      tl: { x: 0, y: -15 },
      br: { x: 25, y: 10 },
    });
    const hex = at(2, 0, 0, 10, 10);
    hex.is3D = true;
    setShape(hex, 'Hexagon');
    expect(modifierElementAdjustments(hex)).toEqual({ dx: 15, dy: 7 });
    const multiple = at(3, 0, 0, 10, 10);
    multiple.isMultiple = true;
    expect(nodeBoundingBoxValues(multiple, false)).toEqual({
      tl: { x: 0, y: -10 },
      br: { x: 20, y: 10 },
    });
    expect(modifierElementAdjustments(at(4, 0, 0, 1, 1))).toEqual({ dx: 0, dy: 0 });
  });

  it('leaves the far corner unrounded when asked', () => {
    expect(nodeBoundingBoxValues(at(1, 0, 0, 10.4, 10.6), false).br).toEqual({ x: 10.4, y: 10.6 });
    expect(nodeBoundingBoxValues(at(1, 0, 0, 10.4, 10.6), true).br).toEqual({ x: 10, y: 11 });
  });
});

describe('nodeBoundingBoxValues, outside label and icon', () => {
  it('throws until #1478 adds the label geometry', () => {
    const labeled = at(1, 0, 0, 10, 10);
    labeled.label = { text: 'x', position: 2, width: 5, height: 5, positionFixed: false };
    expect(() => nodeBoundingBoxValues(labeled, true)).toThrow(/label geometry/);
    const icon = at(2, 0, 0, 10, 10);
    icon.icon = { position: 1, positionFixed: false };
    expect(() => nodeBoundingBoxValues(icon, true)).toThrow(/label geometry/);
    const inside = at(3, 0, 0, 10, 10);
    inside.label = { text: 'x', position: 17, width: 5, height: 5, positionFixed: false };
    expect(() => nodeBoundingBoxValues(inside, true)).not.toThrow();
  });
});
