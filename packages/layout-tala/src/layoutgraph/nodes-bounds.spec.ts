// Mermaid's own code, under the MIT License: see the NOTICE file.

// Go has no direct test of Nodes.BoundingBox; these values are worked out from node.go
// (boundingBoxValues, modifierElementAdjustments), with the outside label and icon parts.
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { labelledBoundingBoxValues, labelledNodesBoundingBox } from './node-fit.ts';
import { modifierElementAdjustments } from './nodes-bounds.ts';
import { newNode, setShape } from './node.ts';

function at(id: number, x: number, y: number, w: number, h: number) {
  const n = newNode(id, w, h);
  n.topLeft = { x, y };
  return n;
}

describe('nodesBoundingBox', () => {
  it('is the infinite inverted box for no nodes', () => {
    expect(labelledNodesBoundingBox([], true)).toEqual({
      tl: { x: -Infinity, y: -Infinity },
      br: { x: Infinity, y: Infinity },
    });
  });

  it('is undefined when a node has no position', () => {
    expect(labelledNodesBoundingBox([at(1, 0, 0, 1, 1), newNode(2, 1, 1)], true)).toBeUndefined();
  });

  it('spans the nodes and rounds the far corner', () => {
    const box = labelledNodesBoundingBox([at(1, 0, 0, 10, 10), at(2, 20.5, 30, 10.2, 5)], true);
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
    expect(labelledBoundingBoxValues(n, undefined, true)).toEqual({
      tl: { x: 97, y: 96 },
      br: { x: 115, y: 116 },
    });
  });

  it('adds the faces of 3D and multiple nodes', () => {
    const threeD = at(1, 0, 0, 10, 10);
    threeD.is3D = true;
    expect(modifierElementAdjustments(threeD)).toEqual({ dx: 15, dy: 15 });
    expect(labelledBoundingBoxValues(threeD, undefined, true)).toEqual({
      tl: { x: 0, y: -15 },
      br: { x: 25, y: 10 },
    });
    const hex = at(2, 0, 0, 10, 10);
    hex.is3D = true;
    setShape(hex, 'Hexagon');
    expect(modifierElementAdjustments(hex)).toEqual({ dx: 15, dy: 7 });
    const multiple = at(3, 0, 0, 10, 10);
    multiple.isMultiple = true;
    expect(labelledBoundingBoxValues(multiple, undefined, false)).toEqual({
      tl: { x: 0, y: -10 },
      br: { x: 20, y: 10 },
    });
    expect(modifierElementAdjustments(at(4, 0, 0, 1, 1))).toEqual({ dx: 0, dy: 0 });
  });

  it('leaves the far corner unrounded when asked', () => {
    expect(labelledBoundingBoxValues(at(1, 0, 0, 10.4, 10.6), undefined, false).br).toEqual({
      x: 10.4,
      y: 10.6,
    });
    expect(labelledBoundingBoxValues(at(1, 0, 0, 10.4, 10.6), undefined, true).br).toEqual({
      x: 10,
      y: 11,
    });
  });
});

describe('labelledBoundingBoxValues, outside label and icon', () => {
  it('reaches past an outside label, by twice the padding unless the node is at the edge', () => {
    const labeled = at(1, 0, 0, 10, 10);
    // OUTSIDE_TOP_CENTER: centred above the node, 5 above its top.
    labeled.label = { text: 'x', position: 2, width: 20, height: 6, positionFixed: false };
    const other = at(2, -100, -100, 10, 10);
    expect(labelledBoundingBoxValues(labeled, [labeled], true)).toEqual({
      tl: { x: -10, y: -16 },
      br: { x: 20, y: 10 },
    });
    expect(labelledBoundingBoxValues(labeled, [labeled, other], true)).toEqual({
      tl: { x: -15, y: -21 },
      br: { x: 20, y: 10 },
    });
    // Without the peer set, Go leaves the label out.
    expect(labelledBoundingBoxValues(labeled, undefined, true).tl).toEqual({ x: 0, y: 0 });
  });

  it('reserves the full icon size around an outside icon', () => {
    const icon = at(1, 0, 0, 10, 10);
    // OUTSIDE_TOP_LEFT, 64 wide: from 5 left of the node to 69 above it.
    icon.icon = { position: 1, positionFixed: false };
    expect(labelledBoundingBoxValues(icon, [icon], true)).toEqual({
      tl: { x: -15, y: -79 },
      br: { x: 69, y: 10 },
    });
  });

  it('ignores an inside label', () => {
    const inside = at(3, 0, 0, 10, 10);
    inside.label = { text: 'x', position: 17, width: 5, height: 5, positionFixed: false };
    expect(labelledBoundingBoxValues(inside, [inside], true)).toEqual({
      tl: { x: 0, y: 0 },
      br: { x: 10, y: 10 },
    });
  });
});
