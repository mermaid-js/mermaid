/**
 * Shared primary-atom and postfix-quantifier helpers for the railroad notation parsers (ABNF,
 * EBNF, PEG) that share `String` terminals, `Id` non-terminals, grouped sub-expressions, and
 * `?`/`*`/`+` wrapping.
 */
import type { Range } from '@mermaid-js/core/parser-kit';
import { stringValue } from './convert.ts';
import { RailroadParser } from './parser.ts';
import { T } from './tokens.ts';
import { labelled, leaf, optional, repetition } from './tree.ts';
import type { Draft } from './tree.ts';

const GROUP_CLOSER: Readonly<Record<number, number>> = {
  [T.LParen]: T.RParen,
  [T.LBracket]: T.RBracket,
  [T.LBrace]: T.RBrace,
};

export abstract class NotationParser extends RailroadParser {
  /**
   * Read a primary expression: `String` terminal, `Id` nonterminal, an optional notation-specific
   * atom (`extra`), or a grouped sub-expression (`(...)`, `[...]`, `{...}`) allowed by `want`.
   */
  protected primaryAtom(
    want: readonly number[],
    readGroup: () => Draft,
    extra?: (k: number, j: number, range: Range) => Draft | undefined
  ): Draft {
    this.startElement(want);
    const k = this.kind();
    const j = this.i;
    const range = this.range();
    if (k === T.String) {
      this.i++;
      const text = this.written(j, (s) => stringValue(this.notation, s));
      return labelled(leaf('terminal', text, range), this.src, range);
    }
    if (k === T.Id) {
      this.i++;
      const name = this.written(j);
      this.reference(name, range);
      return leaf('nonterminal', name, range);
    }
    const other = extra?.(k, j, range);
    if (other) return other;
    const closer = GROUP_CLOSER[k];
    if (closer === undefined || !want.includes(k)) this.fail(want);
    this.i++;
    const inner = this.nested(range, readGroup);
    const close = this.expect(closer);
    if (k === T.LParen) return inner;
    const whole = this.span(j, close);
    return this.deep(
      k === T.LBracket ? optional(inner, whole) : repetition(inner, 0, Infinity, whole)
    );
  }

  /** Wrap `inner` in `?` (`Question`) or `+`/`*` (`Plus`/`Star`). */
  protected quantified(inner: Draft, opKind: number, range: Range): Draft {
    if (opKind === T.Question) return this.deep(optional(inner, range));
    return this.deep(repetition(inner, opKind === T.Plus ? 1 : 0, Infinity, range));
  }
}
