// cspell:words nonterminal
/**
 * Label ranges (D944): a terminal's text and a special's text are drawn and referred to nowhere
 * else, so each is its node's label, without its quotes or `?`s. A rule's name and a nonterminal
 * name a rule, and have none; nor do PEG's predicates and `.`, drawn from syntax.
 */
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { parseRailroad } from './parse.ts';

/** Every node that has a label, and the AST's other nodes' types, depth first. */
function labels(src: string): string[] {
  const out: string[] = [];
  const walk = (n: AstNode) => {
    const r = n.labelRange;
    out.push(r ? `${n.type} ${src.slice(r.start, r.end)}` : n.type);
    for (const c of n.children ?? []) walk(c);
  };
  for (const n of parseRailroad(src).ast.children) walk(n);
  return out;
}

describe('railroad label ranges (D944)', () => {
  it.each([
    [
      'IR',
      'railroad-beta\na = sequence(terminal(" if "), nonterminal("b"), special("else part"));\nb = terminal("");',
      [
        'Header',
        'Rule',
        'sequence',
        'terminal if',
        'nonterminal',
        'special else part',
        'Rule',
        'terminal',
      ],
    ],
    [
      'EBNF',
      'railroad-ebnf-beta\na ::= "+" | \'-\' | ? any digit ? | b - "x" ;\nb ::= "`md`" ;',
      [
        'Header',
        'Rule',
        'choice',
        'terminal +',
        'terminal -',
        'special any digit',
        'sequence',
        'nonterminal',
        'terminal',
        'terminal x',
        'Rule',
        'terminal md',
      ],
    ],
    [
      'ABNF',
      'railroad-abnf-beta\na = "abc" / %x41-5A / b ;\nb = "b" ;',
      [
        'Header',
        'Rule',
        'choice',
        'terminal abc',
        'terminal %x41-5A',
        'nonterminal',
        'Rule',
        'terminal b',
      ],
    ],
    [
      'PEG',
      'railroad-peg-beta\na <- &"x" "ab" / !b . \'c\' ;\nb <- "b" ;',
      [
        'Header',
        'Rule',
        'choice',
        'sequence',
        'special',
        'terminal ab',
        'sequence',
        'special',
        'special',
        'terminal c',
        'Rule',
        'terminal b',
      ],
    ],
  ])('%s', (_, src, expected) => {
    expect(parseRailroad(src).diagnostics).toEqual([]);
    expect(labels(src)).toEqual(expected);
  });
});
