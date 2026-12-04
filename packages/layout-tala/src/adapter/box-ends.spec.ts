// Mermaid's own code, under the MIT License: see the NOTICE file.

import { describe, expect, it } from 'vitest';
import { endsOnBoxes } from './box-ends.ts';

const box = { x: 0, y: 0, width: 100, height: 40 };
const far = { x: 300, y: 0, width: 100, height: 40 };

describe('endsOnBoxes (D785)', () => {
  it('puts an end TALA left on its oval back on the side of the box', () => {
    // An end on the ellipse of an Oval, 10 px inside the box's right side.
    const route = [
      { x: 90, y: 20 },
      { x: 300, y: 20 },
    ];
    expect(endsOnBoxes(route, box, far)).toEqual([
      { x: 100, y: 20 },
      { x: 300, y: 20 },
    ]);
  });

  it('cuts a route where it first enters the box, from either end', () => {
    const route = [
      { x: 310, y: 30 },
      { x: 200, y: 30 },
      { x: 200, y: 20 },
      { x: 95, y: 20 },
    ];
    expect(endsOnBoxes(route, far, box)).toEqual([
      { x: 300, y: 30 },
      { x: 200, y: 30 },
      { x: 200, y: 20 },
      { x: 100, y: 20 },
    ]);
  });

  it('leaves an end on a side, and an end at a group, as it is', () => {
    const route = [
      { x: 100, y: 20 },
      { x: 300, y: 20 },
    ];
    expect(endsOnBoxes(route, box, far)).toBe(route);
    const inner = [
      { x: 90, y: 20 },
      { x: 300, y: 20 },
    ];
    expect(endsOnBoxes(inner, undefined, undefined)).toBe(inner);
  });

  it('leaves a route that never leaves its box as it is', () => {
    const route = [
      { x: 10, y: 10 },
      { x: 20, y: 10 },
    ];
    expect(endsOnBoxes(route, box, box)).toEqual(route);
  });

  it('puts an end a pixel outside its box back on the side, and leaves one far outside', () => {
    // A diamond's vertex, as TALA traces it: one pixel past the box.
    const route = [
      { x: 101, y: 20 },
      { x: 300, y: 20 },
      { x: 300, y: 12 },
    ];
    expect(endsOnBoxes(route, box, far)).toEqual([
      { x: 100, y: 20 },
      { x: 300, y: 20 },
      { x: 300, y: 12 },
    ]);
    const away = [
      { x: 130, y: 20 },
      { x: 300, y: 20 },
    ];
    expect(endsOnBoxes(away, box, far)).toBe(away);
  });
});
