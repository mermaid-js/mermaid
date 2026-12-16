import type { LayoutModel } from '@mermaid-js/core/layout';
import { describe, expect, it } from 'vitest';
import type { StateNodeView } from './prepare.ts';
import { endsOnPseudoStates } from './symbol-ends.ts';

const view = (shape: StateNodeView['shape'], w: number, h: number): StateNodeView =>
  ({ id: 's', shape, w, h }) as unknown as StateNodeView;

const model = (size: number): LayoutModel =>
  ({
    nodes: new Map([['s', { x: 100, y: 100, width: size, height: size }]]),
    edges: new Map([
      [
        'e',
        {
          points: [
            { x: 100, y: 100 + size / 2, axis: 'v' },
            { x: 100, y: 300, axis: 'v' },
          ],
          ports: {},
        },
      ],
    ]),
  }) as unknown as LayoutModel;

const ENDS = new Map([['e', { source: 's', target: 'b' }]]);

describe('endsOnPseudoStates (D789)', () => {
  it('takes an end on the side of a grown start state to the circle', () => {
    const laid = endsOnPseudoStates(model(160), new Map([['s', view('start', 14, 14)]]), ENDS);
    expect(laid.edges.get('e')?.points[0]?.y).toBeCloseTo(107, 5);
  });

  it('takes an end on a grown choice to the diamond', () => {
    const laid = endsOnPseudoStates(model(160), new Map([['s', view('choice', 28, 28)]]), ENDS);
    expect(laid.edges.get('e')?.points[0]?.y).toBeCloseTo(114, 5);
  });

  it('leaves a state whose box was not grown, and a state that is not a symbol, as they are', () => {
    const same = model(14);
    expect(endsOnPseudoStates(same, new Map([['s', view('start', 14, 14)]]), ENDS)).toBe(same);
    const big = model(160);
    expect(endsOnPseudoStates(big, new Map([['s', view('state', 14, 14)]]), ENDS).edges).toEqual(
      big.edges
    );
  });
});
