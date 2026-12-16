/**
 * Label ranges (D944): the AST node of each element that draws a label of its own gives the
 * span the user would retype, without the `:`, `as`, colour, `wrap:` prefix, quotes or blanks.
 * A participant drawn with its id, and statements that draw no text, have none.
 */
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { parseSequence } from './index.ts';

const SRC = `sequenceDiagram
  box Aqua Group "One"
    participant A as Alice
    actor B
  end
  box rgb(1, 2, 3) wrap: Second box
    participant C@{ "type": "database", "alias": "The DB" }
  end
  box Lonely
    participant D as  "Dee"
  end
  participant F@{ type: actor }
  create participant E as nowrap:Eve
  A->>E: hi
  A->>B: Hello there
  A-)B:wrap: "quoted"
  B-->>A:
  Note right of A: a note
  Note over A,B: \`md\`
  loop Every minute
    A->>B: tick
  end
  alt  :wrap: is sick
    B->>A: Not so good
  else is well
    B->>A: Fine
  else
    B->>A: hmm
  end
  par
    A->>B: x
  and Second
    A->>B: y
  end
  rect rgb(0,0,0)
    activate A
    deactivate A
  end
  destroy E
  A->>E: bye
  title Hello
`;

/** Every AST node's id with its label as written, or `-` for none. */
function labels(src: string): Record<string, string> {
  const r = parseSequence(src);
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const out: Record<string, string> = {};
  const walk = (n: AstNode) => {
    const l = n.labelRange;
    if (l) expect(l.start >= n.range.start && l.end <= n.range.end, n.id).toBe(true);
    out[n.id] = l ? src.slice(l.start, l.end) : '-';
    for (const c of n.children ?? []) walk(c);
  };
  walk(r.ast);
  return out;
}

describe('label ranges (D944)', () => {
  const got = labels(SRC);
  it.each([
    ['box:1', 'Group "One"'],
    ['p:A', 'Alice'],
    ['p:B', '-'],
    ['box:2', 'Second box'],
    ['p:C', 'The DB'],
    ['box:3', 'Lonely'],
    ['p:D', 'Dee'],
    ['p:F', '-'],
    ['p:E', 'Eve'],
    ['m:A>E', 'hi'],
    ['m:A>B', 'Hello there'],
    ['m:A>B#2', 'quoted'],
    ['m:B>A', ''],
    ['p:A@2', '-'],
    ['note:1', 'a note'],
    ['note:2', 'md'],
    ['f:loop#1', 'Every minute'],
    ['f:alt#1', 'is sick'],
    ['st:1', 'is well'],
    ['st:2', '-'],
    ['f:par#1', '-'],
    ['st:3', 'Second'],
    ['st:4', '-'],
    ['st:5', '-'],
    ['st:7', '-'],
    ['st:8', '-'],
  ])('%s → %s', (id, label) => {
    expect(got[id]).toBe(label);
  });

  it('takes the `as` text over the `@{ alias }`, unless it is the id', () => {
    const src = `sequenceDiagram
  participant A@{ "alias": 'Data' } as Alice
  participant B@{ "alias": "Data B" } as B
`;
    expect(labels(src)).toMatchObject({ 'p:A': 'Alice', 'p:B': 'Data B' });
  });
});
