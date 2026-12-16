import { expect, it } from 'vitest';
import { solveSpanPositions } from './span-positions.ts';

it('balances a long span without reopening a shorter critical span', () => {
  expect(
    solveSpanPositions(4, [
      { from: 0, to: 1, length: 100 },
      { from: 1, to: 2, length: 100 },
      { from: 2, to: 3, length: 100 },
      { from: 0, to: 3, length: 650 },
      { from: 0, to: 1, length: 250 },
    ])
  ).toEqual([0, 250, 450, 650]);
});
