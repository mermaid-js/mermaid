import { describe, expect, it } from 'vitest';
// @ts-expect-error No types available for JISON
import { parser } from './parser/classDiagram.jison';
import { ClassDB } from './classDb.js';

const layoutNodes = (text: string) => {
  const classDb = new ClassDB();
  parser.yy = classDb;
  parser.parse(text);
  return classDb.getData().nodes;
};

describe('class namespace containment cycles', () => {
  it('does not make a class its own parent when it shares its namespace name', () => {
    const nodes = layoutNodes('classDiagram\nnamespace A {\n  class A\n  class B\n}');

    expect(nodes.filter((node) => node.parentId === node.id)).toEqual([]);
  });

  it('keeps one layout node per id when a class shares its namespace name', () => {
    const nodes = layoutNodes('classDiagram\nnamespace A {\n  class A\n  class B\n}');
    const ids = nodes.map((node) => node.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps a class in its namespace when an outer namespace has the same name', () => {
    const nodes = layoutNodes('classDiagram\nnamespace A {\n  namespace B {\n    class A\n  }\n}');
    const parentOf = new Map(nodes.map((node) => [node.id, node.parentId]));

    expect(parentOf.get('A')).toBe('A.B');
    expect(parentOf.get('A.B')).not.toBe('A');
    expect(new Set(nodes.map((node) => node.id)).size).toBe(nodes.length);
  });

  it('picks a free layout id when the default namespace id is also taken', () => {
    const classDb = new ClassDB();
    classDb.addNamespace('A');
    classDb.popNamespace();
    classDb.addClass('A');
    classDb.addClass('A-namespace');
    classDb.addClassesToNamespace('A', ['A'], []);

    const nodes = classDb.getData().nodes;
    const ids = nodes.map((node) => node.id);

    expect(ids).toContain('A-namespace-1');
    expect(nodes.find((node) => node.id === 'A' && !node.isGroup)?.parentId).toBe('A-namespace-1');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('disambiguates a namespace whose name collides with a lollipop interface id', () => {
    const nodes = layoutNodes('classDiagram\nnamespace interface0 {\n  class A\n}\nFoo ()-- A');
    const ids = nodes.map((node) => node.id);

    expect(ids).toContain('interface0-namespace');
    expect(nodes.find((node) => node.id === 'A')?.parentId).toBe('interface0-namespace');
    expect(new Set(ids).size).toBe(ids.length);
  });
});
