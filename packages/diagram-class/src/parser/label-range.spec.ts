/**
 * `labelRange` of the class AST (D944): the label each drawn element shows, as the user would
 * retype it, and none where the drawn text is a name other statements refer to.
 */
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { parseClass } from '../testing.ts';

const SRC = `classDiagram
  class Animal["Animal label"] {
    +String name
    +eat() void
  }
  class Plain
  class Md["\`md label\`"]
  Animal <|-- Duck : inherits
  Animal "1" --> "many" Leg
  A --> B : "quoted label"
  Duck : +swim()
  note for Duck "a note"
  note "free note"
  namespace Zoo["Zoo label"] {
    class Cage
  }
  namespace Named {
    class X
  }
  Foo ()-- Bar
`;

/** Every AST node's label as written, by id (`undefined`: none). */
function labels(src: string): Map<string, string | undefined> {
  const out = new Map<string, string | undefined>();
  const walk = (n: AstNode) => {
    const r = n.labelRange;
    out.set(n.id, r && src.slice(r.start, r.end));
    for (const c of n.children ?? []) walk(c);
  };
  walk(parseClass(src).ast);
  return out;
}

describe('class label ranges (D944)', () => {
  const got = labels(SRC);
  it.each([
    ['n:Animal', 'Animal label'], // class A["label"]
    ['n:Md', 'md label'], // a Markdown string, without its quotes and backticks
    ['m:Animal#1', '+String name'], // a member of the body
    ['m:Animal#2', '+eat() void'],
    ['m:Duck#1', '+swim()'], // `A : member`, without the `:`
    ['e:Animal>Duck', 'inherits'], // a relation's `: label`
    ['e:A>B', 'quoted label'],
    ['note:1', 'a note'], // note for A "…"
    ['note:2', 'free note'],
    ['s:Zoo', 'Zoo label'], // namespace A["label"]
  ])('%s → %j', (id, label) => {
    expect(got.get(id)).toBe(label);
  });

  it.each([
    'n:Plain', // a class drawn with its name
    'e:Animal>Leg', // a relation with multiplicities only
    'n:Animal@2', // a class mention
    's:Named', // a namespace drawn with its name
    'i:Foo', // a lollipop interface: its name is a symbol
    'n:Bar',
  ])('%s has none', (id) => {
    expect(got.has(id)).toBe(true);
    expect(got.get(id)).toBeUndefined();
  });
});
