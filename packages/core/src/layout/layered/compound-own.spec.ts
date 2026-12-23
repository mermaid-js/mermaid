import { expect, it } from 'vitest';
import { cnode } from './compound.ts';
import { rightmostOwnLine, type BandLevel } from './compound-own.ts';
import { lnode } from './layered.ts';

it('uses the local position of the containing item for a nested member', () => {
  const member = cnode(10, 10, 2);
  member.x = 15;
  const left = lnode(20, 20);
  const right = lnode(40, 40);
  left.x = 10;
  right.x = 80;
  const band: BandLevel = {
    nodes: [member, cnode(20, 20, 3), cnode(40, 40, 3), cnode(100, 100)],
    edges: [],
    level: {
      id: 3,
      dir: 'TB',
      items: [1, 2],
      edges: [],
      ports: [],
      portOf: new Map(),
      own: [],
      x: 0,
      y: 0,
    },
    local: Int32Array.of(0, 0, 1),
    lnodes: [left, right],
    boxX: (node) => node.x,
    hooks: undefined,
  };
  const own = [{ ei: 0, group: 3, member: 0, fromGroup: true, offset: 2 }];
  expect(rightmostOwnLine(band, own)).toBe(77);
});
