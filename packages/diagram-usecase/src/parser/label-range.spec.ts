/** `labelRange` on the usecase AST (D944): labels, not the names statements refer to. */
import { describe, expect, it } from 'vitest';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { parseUsecase } from './parser.ts';

const SRC = `usecase-beta
  actor User
  actor Admin(" Administrator ")
  actor "Quoted Name"
  Login(Log in)
  Pay["\`**md** pay\`"]
  Ticks[\`bare ticks\`]
  User --> Login
  User -- "uses it" --> Pay
  Admin <-- back lbl -- Pay
  Login ..> : include Pay
  systemBoundary Sys[" The System "]
    Report(Make report)
  end
  systemBoundary Bare
    X
  end
  note for User "a note"
  note for Admin plain note text
`;

const labels = (src: string): [string, string][] => {
  const out: [string, string][] = [];
  const walk = (n: AstNode) => {
    const r = n.labelRange;
    if (r) out.push([n.id, src.slice(r.start, r.end)]);
    n.children?.forEach(walk);
  };
  parseUsecase(src).ast.children.forEach(walk);
  return out;
};

describe('usecase labelRange', () => {
  it('spans each label, and nothing for a name, a quoted name or `include`', () => {
    expect(labels(SRC)).toEqual([
      ['actor:Admin', 'Administrator'],
      ['usecase:Login', 'Log in'],
      ['usecase:Pay', '**md** pay'],
      ['usecase:Ticks', 'bare ticks'],
      ['rel:User->Pay', 'uses it'],
      ['rel:Admin->Pay', 'back lbl'],
      ['boundary:Sys', 'The System'],
      ['usecase:Report', 'Make report'],
      ['note:1', 'a note'],
      ['note:2', 'plain note text'],
    ]);
  });
});
