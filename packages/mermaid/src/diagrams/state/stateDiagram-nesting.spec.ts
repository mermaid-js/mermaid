import { describe, expect, it, beforeEach } from 'vitest';
// @ts-expect-error No types available for JISON
import stateDiagram, { parser } from './parser/stateDiagram.jison';
import { StateDB } from './stateDb.js';

describe('state diagram nesting', () => {
  let stateDb: StateDB;

  beforeEach(() => {
    stateDb = new StateDB(2);
    parser.yy = stateDb;
    stateDiagram.parser.yy = stateDb;
    stateDiagram.parser.yy.clear();
  });

  const parents = (diagram: string) => {
    parser.parse(diagram);
    return new Map(stateDb.getData().nodes.map((node) => [node.id, node.parentId]));
  };

  const hasParentCycle = (parentOf: Map<string, string | undefined>) =>
    [...parentOf.keys()].some((id) => {
      const seen = new Set<string>();
      let current: string | undefined = id;
      while (current !== undefined) {
        if (seen.has(current)) {
          return true;
        }
        seen.add(current);
        current = parentOf.get(current);
      }
      return false;
    });

  it('does not make a composite state its own parent', () => {
    const parentOf = parents(`stateDiagram-v2
      state Test {
        [*] --> Thing
        Test
      }`);

    expect(parentOf.get('Test')).toBeUndefined();
    expect(parentOf.get('Thing')).toBe('Test');
    expect(hasParentCycle(parentOf)).toBe(false);
  });

  it('does not nest a composite state inside its own descendant', () => {
    const parentOf = parents(`stateDiagram-v2
      state A {
        state B {
          A
        }
      }`);

    expect(parentOf.get('A')).toBeUndefined();
    expect(parentOf.get('B')).toBe('A');
    expect(hasParentCycle(parentOf)).toBe(false);
  });

  it('does not create a cycle when state ids collide with synthetic note group ids', () => {
    const parentOf = parents(`stateDiagram-v2
      state "x" as A----note-0 {
        state "y" as A----parent
      }
      A
      note right of A : hello`);

    expect(hasParentCycle(parentOf)).toBe(false);
  });
});
