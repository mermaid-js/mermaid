/**
 * Label ranges (D944): the AST node of each element that draws a label of its own gives the
 * span the user would retype, without `as`, `:`, parentheses, quotes, `==` or blanks. A
 * participant drawn with its name, `new B()` (it draws the participant's name) and sections
 * without a condition have none.
 */
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { parseZenuml } from './index.ts';

const SRC = `zenuml
  title Demo
  @Actor Alice as "Alice A"
  Bob as Bob Smith
  group "Back end" #ccc {
    Svc
  }
  group Front End {
    Ui
  }
  group "A" "B" {
    Db
  }
  == Phase one ==
  // a comment
  Alice->Bob: async hello
  Bob-->Alice: back
  @return Bob->Alice: annotated
  x = Bob.method(a, b) {
    Svc.call()
    return result
  }
  Bob."do it"
  new Svc(1)
  if ( ok ) {
    Bob.a()
  } else if (meh) {
    Bob.b()
  } else {
    Bob.c()
  }
  loop "Every minute" {
    Bob.d()
  }
  opt maybe later {
    Bob.f()
  }
  try {
    Bob.g()
  } catch (err) {
    Bob.h()
  }
  ref(Alice, Bob) see other
  ref(Bob) "quoted ref"
  selfCall()
`;

/** Every AST node's id with its label as written, or `-` for none. */
function labels(src: string): Record<string, string> {
  const r = parseZenuml(src);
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
    ['st:1', '-'],
    ['p:Alice', 'Alice A'],
    ['p:Bob', 'Bob Smith'],
    ['g:1', 'Back end'],
    ['p:Svc', '-'],
    ['g:2', 'Front End'],
    ['g:3', '-'],
    ['div:1', 'Phase one'],
    ['m:Alice>Bob', 'async hello'],
    ['m:Bob>Alice', 'back'],
    ['m:Bob>Alice#2', 'annotated'],
    ['m:_STARTER_>Bob', 'method(a, b)'],
    ['m:Bob>Svc', 'call()'],
    ['m:Bob>_STARTER_', 'result'],
    ['m:_STARTER_>Bob#2', 'do it'],
    ['m:_STARTER_>Svc', '-'],
    ['f:alt#1', 'ok'],
    ['st:2', 'ok'],
    ['st:3', 'meh'],
    ['st:4', '-'],
    ['f:loop#1', 'Every minute'],
    ['f:opt#1', 'maybe later'],
    ['f:try#1', '-'],
    ['st:7', '-'],
    ['st:8', 'err'],
    ['ref:1', 'see other'],
    ['ref:2', 'quoted ref'],
    ['m:_STARTER_>_STARTER_', 'selfCall()'],
  ])('%s → %s', (id, label) => {
    expect(got[id]).toBe(label);
  });
});
