/**
 * `labelRange` of the state AST (D944): the label each drawn element shows, as the user would
 * retype it, and none where the drawn text is a state's name.
 */
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { parseState } from '../testing.ts';

const SRC = `stateDiagram-v2
  [*] --> s1
  s1 : a description
  state "Quoted desc" as s2
  state "\`md desc\`" as s3
  s1 --> s2 : a label
  s2 --> s3:tight
  state Comp {
    a --> b
  }
  state "Comp title" as C2 {
    c --> d
  }
  note left of s1 : note text
  note right of s2
    multi line
  end note
  note "floating" as N1
  state f <<fork>>
  mermaid emb["Embed title"] {
    flowchart LR
      x --> y
  }
`;

/** Every AST node's label as written, by id (`undefined`: none). */
function labels(src: string): Map<string, string | undefined> {
  const out = new Map<string, string | undefined>();
  const walk = (n: AstNode) => {
    const r = n.labelRange;
    out.set(n.id, r && src.slice(r.start, r.end));
    for (const c of n.children ?? []) walk(c);
  };
  walk(parseState(src).ast);
  return out;
}

describe('state label ranges (D944)', () => {
  const got = labels(SRC);
  it.each([
    ['n:s1@2', 'a description'], // A : description
    ['n:s2', 'Quoted desc'], // state "…" as A
    ['n:s3', 'md desc'], // a Markdown string, without its quotes and backticks
    ['e:s1>s2', 'a label'], // a transition's `: label`
    ['e:s2>s3', 'tight'],
    ['s:C2', 'Comp title'], // state "…" as X { … }
    ['note:1', 'note text'], // note left of A : text
    ['note:2', 'multi line'], // note … end note
    ['n:emb', 'Embed title'], // mermaid id["title"] { … }
  ])('%s → %j', (id, label) => {
    expect(got.get(id)).toBe(label);
  });

  it.each([
    'n:s1', // a state drawn with its name
    'n:[*]start',
    'e:[*]start>s1', // a transition without a label
    's:Comp', // a composite drawn with its name
    'note:3', // a floating note, which is not drawn
    'n:f', // a fork
  ])('%s has none', (id) => {
    expect(got.has(id)).toBe(true);
    expect(got.get(id)).toBeUndefined();
  });
});
