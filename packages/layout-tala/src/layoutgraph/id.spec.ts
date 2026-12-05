// Mermaid's own code, under the MIT License: see the NOTICE file.

// Entity ids (layoutgraph/id.go): exact int64 values, some beyond 2^53.
import { describe, expect, it } from 'vitest';
import { compareEntityIds, entityId } from './id.ts';
import { newNode, sortNodesById } from './node.ts';

describe('entity ids', () => {
  const large = 5361704182646325489n; // a cluster vessel id of TALA's `clusters` golden

  it('are numbers while that is exact and bigints beyond', () => {
    expect(entityId(7n)).toBe(7);
    expect(entityId(7)).toBe(7);
    expect(entityId(large)).toBe(large);
    expect(entityId(BigInt(Number.MAX_SAFE_INTEGER))).toBe(Number.MAX_SAFE_INTEGER);
    expect(entityId(BigInt(Number.MAX_SAFE_INTEGER) + 1n)).toBe(9007199254740992n);
    expect(() => entityId(2 ** 60)).toThrow(RangeError);
  });

  it('order exactly across the two representations', () => {
    expect(compareEntityIds(3, large)).toBe(-1);
    expect(compareEntityIds(large, large + 1n)).toBe(-1);
    expect(compareEntityIds(large, large)).toBe(0);
    expect(compareEntityIds(-2, -5)).toBe(1);
    // As doubles the next two would be equal.
    expect(compareEntityIds(9007199254740993n, 9007199254740992n)).toBe(1);
  });

  it('sort nodes as Go sorts them by id', () => {
    const nodes = [large, 55823958, large - 1n, 3].map((id) => newNode(entityId(id), 1, 1));
    sortNodesById(nodes);
    expect(nodes.map((n) => n.id)).toEqual([3, 55823958, large - 1n, large]);
  });
});
