import { describe, expect, it } from 'vitest';
import type { Point } from '../../types.ts';
import type { Edge } from '../layoutData.ts';
import { collapseRouteSpikes, withoutSpikes } from '../direction/spikeRemoval.ts';

const route = (...xy: [number, number][]): Point[] => xy.map(([x, y]) => ({ x, y }));

describe('withoutSpikes', () => {
  it('cuts a run out along a line and straight back on it', () => {
    expect(withoutSpikes(route([0, 0], [20, 0], [20, -40], [20, 100], [0, 100]))).toEqual(
      route([0, 0], [20, 0], [20, 100], [0, 100])
    );
  });

  it('cuts every spike, including one that only shows once another is cut', () => {
    expect(withoutSpikes(route([0, 0], [50, 0], [80, 0], [30, 0], [30, 40]))).toEqual(
      route([0, 0], [30, 0], [30, 40])
    );
  });

  it('judges a turn by its angle, not by how long the legs are', () => {
    expect(withoutSpikes(route([0, 0], [100, 0], [20, 0.0005]))).toEqual(
      route([0, 0], [20, 0.0005])
    );
    const turning = route([0, 0], [0.02, 0], [0.01, 0.02]);
    expect(withoutSpikes(turning)).toEqual(turning);
  });

  it('judges a turn the same whichever way the route is read', () => {
    for (const turning of [
      route([0, 0], [10, 0], [9.998, 0.0009]),
      route([0, 0], [20, 0], [-200, 0.0015]),
    ]) {
      const spikes = withoutSpikes(turning).length < turning.length;
      const backwards = [...turning].reverse();
      expect(withoutSpikes(backwards).length < backwards.length).toBe(spikes);
    }
  });

  it('leaves no point in the middle of a straight leg after cutting a fold', () => {
    expect(withoutSpikes(route([0, 0], [20, 0], [20, 50], [20, 20], [20, 80], [0, 80]))).toEqual(
      route([0, 0], [20, 0], [20, 80], [0, 80])
    );
  });

  it('keeps a route that turns, and one that runs straight on', () => {
    const turning = route([0, 0], [20, 0], [20, 40], [0, 40]);
    expect(withoutSpikes(turning)).toEqual(turning);
    expect(withoutSpikes(route([0, 0], [10, 0], [30, 0]))).toEqual(route([0, 0], [10, 0], [30, 0]));
  });
});

describe('collapseRouteSpikes', () => {
  it('rewrites a route that has a spike and leaves the others and layout-only edges alone', () => {
    const spiked: Edge = {
      id: 'a',
      start: 'x',
      end: 'y',
      points: route([0, 0], [20, 0], [20, -40], [20, 100]),
    };
    const clean: Edge = { id: 'b', start: 'x', end: 'y', points: route([0, 0], [20, 0], [20, 9]) };
    const layoutOnly: Edge = { ...spiked, id: 'c', isLayoutOnly: true };
    const before = layoutOnly.points;
    collapseRouteSpikes([spiked, clean, layoutOnly]);
    expect(spiked.points).toEqual(route([0, 0], [20, 0], [20, 100]));
    expect(clean.points).toEqual(route([0, 0], [20, 0], [20, 9]));
    expect(layoutOnly.points).toBe(before);
  });

  it('leaves a route that would collapse to a single point as it is', () => {
    const loop: Edge = { id: 'l', start: 'x', end: 'x', points: route([0, 0], [20, 0], [0, 0]) };
    collapseRouteSpikes([loop]);
    expect(loop.points).toEqual(route([0, 0], [20, 0], [0, 0]));
  });
});
