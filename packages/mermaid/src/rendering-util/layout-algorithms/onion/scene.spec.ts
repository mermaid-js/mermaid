import { describe, expect, it } from 'vitest';
import type { LayoutData, Node } from '../../types.js';
import { buildContext } from './context.js';
import { hexagonPolygon, type Box } from './geometry.js';
import { makeFrameShape, scan, scanNewNode, type Scene } from './scene.js';

function leaf(id: string, parentId?: string): Node {
  return { id, parentId, isGroup: false, shape: 'rect', width: 120, height: 60 } as Node;
}

function group(id: string, parentId?: string): Node {
  return { id, parentId, isGroup: true, shape: 'hexagon', padding: 8 } as Node;
}

/** The smallest onion: an adapter on each side, a port each, one use case in the middle. */
const data = {
  nodes: [
    group('adapters'),
    group('core', 'adapters'),
    group('app', 'core'),
    leaf('rest', 'adapters'),
    leaf('inbound', 'core'),
    leaf('uc', 'app'),
    leaf('outbound', 'core'),
    leaf('db', 'adapters'),
  ],
  edges: [
    ['rest', 'inbound'],
    ['inbound', 'uc'],
    ['uc', 'outbound'],
    ['outbound', 'db'],
  ].map(([start, end], i) => ({ id: `e${i}`, start, end })),
} as unknown as LayoutData;

const ctx = buildContext(data, 'vertical');

function at(x: number, y: number): Box {
  return { x, y, width: 120, height: 60 };
}

describe('scan', () => {
  it('names each overlap and the nodes in it when asked for the details', () => {
    const app = makeFrameShape(
      {
        width: 300,
        height: 200,
        depth: 40,
        poly: hexagonPolygon(300, 200, 40),
        title: { x: 0, y: -80, width: 90, height: 24 },
      },
      'app',
      new Set(['uc'])
    );
    const scene: Scene = {
      boxes: new Map([
        ['rest', at(0, -80)],
        ['db', at(20, -70)],
      ]),
      frames: [app],
    };
    const result = scan(ctx, scene, true);
    expect(result.report).toEqual(
      expect.arrayContaining([
        'node rest x node db',
        'node rest x frame app',
        'node rest x title app',
        'node db x frame app',
      ])
    );
    expect(result.count).toBe(result.report.length);
    expect([...result.involved].sort()).toEqual(['db', 'rest']);
  });

  it('stops counting at the limit it is given', () => {
    const scene: Scene = {
      boxes: new Map([
        ['rest', at(0, 0)],
        ['db', at(10, 0)],
        ['uc', at(20, 0)],
      ]),
      frames: [],
    };
    expect(scan(ctx, scene, false).count).toBe(3);
    expect(scan(ctx, scene, false, 2).count).toBe(2);
  });
});

describe('scanNewNode', () => {
  // `db` joins a settled scene between `inbound` and `uc`, on a settled label, with its own edge
  // from `outbound` running through `rest`.
  const scene: Scene = {
    boxes: new Map([
      ['inbound', at(0, 0)],
      ['uc', at(0, 300)],
      ['outbound', at(400, 0)],
      ['rest', at(200, 75)],
      ['db', at(0, 150)],
    ]),
    frames: [],
  };
  const labels = [{ x: 0, y: 150, width: 40, height: 16 }];

  it('counts what the new node adds: a label under it, an edge through it, its edge through another', () => {
    expect(scanNewNode(ctx, scene, 'db', labels)).toBe(3);
    expect(scanNewNode(ctx, scene, 'db', [])).toBe(2);
  });

  it('stops counting at the limit it is given', () => {
    expect(scanNewNode(ctx, scene, 'db', labels, 1)).toBe(1);
  });
});
