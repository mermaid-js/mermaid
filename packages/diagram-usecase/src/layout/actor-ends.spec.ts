import type { LayoutModel } from '@mermaid-js/core/layout';
import { describe, expect, it } from 'vitest';
import { endsOnActors } from './actor-ends.ts';
import type { UsecasePrepared } from './prepare.ts';

const prepared = {
  graph: { nodes: [{ id: 'a', width: 40, height: 60 }] },
  nodes: new Map([['a', { kind: 'actor' }]]),
  edges: [{ id: 'e', source: 'a', target: 'b' }],
} as unknown as UsecasePrepared;

const ENDS = new Map([['e', { source: 'a', target: 'b' }]]);

const model = (box: { width: number; height: number }): LayoutModel =>
  ({
    nodes: new Map([['a', { x: 100, y: 100, ...box }]]),
    edges: new Map([
      [
        'e',
        {
          points: [
            { x: 100, y: 100 + box.height / 2, axis: 'v' },
            { x: 100, y: 300, axis: 'v' },
          ],
          ports: {},
        },
      ],
    ]),
  }) as unknown as LayoutModel;

describe('endsOnActors (D785)', () => {
  it('takes an end on the side of a grown actor box to the box it was measured at', () => {
    const laid = endsOnActors(model({ width: 120, height: 120 }), prepared, ENDS);
    // The side is at y = 160; the measured box ends at y = 130.
    expect(laid.edges.get('e')?.points[0]).toMatchObject({ x: 100, y: 130 });
  });

  it('leaves the model as it is when the box was not grown', () => {
    const same = model({ width: 40, height: 60 });
    expect(endsOnActors(same, prepared, ENDS)).toBe(same);
  });
});
