import { describe, expect, it } from 'vitest';
import {
  circularMean,
  clipSegmentToBox,
  clipSegmentToConvex,
  hexagonPolygon,
  pointInConvex,
  segmentHitsBox,
} from './geometry.js';

const box = { x: 0, y: 0, width: 20, height: 10 };

describe('clipSegmentToBox', () => {
  it('returns the part of a segment inside the box, as fractions of its length', () => {
    expect(clipSegmentToBox({ x: -20, y: 0 }, { x: 20, y: 0 }, box)).toEqual([0.25, 0.75]);
  });

  it('misses a segment that runs parallel to a side, outside the box', () => {
    expect(clipSegmentToBox({ x: -20, y: 8 }, { x: 20, y: 8 }, box)).toBeUndefined();
    expect(clipSegmentToBox({ x: 15, y: -20 }, { x: 15, y: 20 }, box)).toBeUndefined();
  });

  it('misses a segment that stops short of the box', () => {
    expect(clipSegmentToBox({ x: -40, y: 0 }, { x: -20, y: 0 }, box)).toBeUndefined();
  });
});

describe('segmentHitsBox', () => {
  it('counts a crossing but not a touch at a corner', () => {
    expect(segmentHitsBox({ x: -20, y: -20 }, { x: 20, y: 20 }, box)).toBe(true);
    expect(segmentHitsBox({ x: 10, y: -10 }, { x: 20, y: -5 }, box)).toBe(false);
  });
});

describe('clipSegmentToConvex', () => {
  it('clips against a hexagon in either winding', () => {
    const hexagon = hexagonPolygon(100, 60, 20);
    const forward = clipSegmentToConvex({ x: 0, y: -100 }, { x: 0, y: 100 }, hexagon);
    const backward = clipSegmentToConvex(
      { x: 0, y: -100 },
      { x: 0, y: 100 },
      [...hexagon].reverse()
    );
    expect(forward).toEqual([0.35, 0.65]);
    expect(backward).toEqual(forward);
  });

  it('misses a segment that passes outside', () => {
    expect(
      clipSegmentToConvex({ x: 80, y: -100 }, { x: 80, y: 100 }, hexagonPolygon(100, 60, 20))
    ).toBeUndefined();
  });
});

describe('pointInConvex', () => {
  it('shrinks the polygon by a positive margin and grows it by a negative one', () => {
    const hexagon = hexagonPolygon(100, 60, 20);
    expect(pointInConvex(hexagon, { x: 48, y: 0 }, 0)).toBe(true);
    expect(pointInConvex(hexagon, { x: 48, y: 0 }, 5)).toBe(false);
    expect(pointInConvex(hexagon, { x: 52, y: 0 }, -5)).toBe(true);
  });
});

describe('circularMean', () => {
  it('has no mean for no angles', () => {
    expect(circularMean([])).toBeUndefined();
  });

  it('averages across the ±π seam', () => {
    expect(Math.abs(circularMean([Math.PI - 0.1, -Math.PI + 0.1])!)).toBeCloseTo(Math.PI);
  });
});
