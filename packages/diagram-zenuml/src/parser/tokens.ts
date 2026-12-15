/**
 * ZenUML diagram token kinds: 1-to-1 with `grammar/zenuml.ebnf` so semantic highlighting,
 * TextMate, Monarch and Lezer agree on every token (D94). Kinds are plain numbers (TS enums
 * are banned).
 */
import { FIRST_DIAGRAM_KIND, Kind, kindSet } from '@mermaid-js/core/parser-kit';
import type { TokenStream } from '@mermaid-js/core/parser-kit';

const F = FIRST_DIAGRAM_KIND;

export const T = {
  /** The `zenuml` header. */
  Header: F,
  /** `title` starting a diagram title line. */
  Title: F + 1,
  /** The text following `title` to the end of the line. */
  TitleText: F + 2,
  /** `accTitle: …` to the end of the line or a `%%` comment. */
  AccTitle: F + 3,
  /** `accDescr: …` or `accDescr { … }`. */
  AccDescr: F + 4,
  /** `// …` ZenUML comment (attached to statements, ignored on participant declarations). */
  ZenComment: F + 5,
  /** `== …` divider line. */
  Divider: F + 6,
  /** `<<…>>` stereotype annotation on a participant. */
  Stereotype: F + 7,
  /** Ignored PlantUML wrapper (`@startuml`, `@enduml`, `@startzenuml`, `@endzenuml`). */
  Wrapper: F + 8,
  /** `@Actor`, `@Database`, `@Starter`, `@return`, `@reply`, `@EC2`, … */
  Annotator: F + 9,
  /** `#HEX` or `#name` colour on a participant or group. */
  Color: F + 10,
  /** `as` keyword in participant alias declarations. */
  As: F + 11,
  /** `group` keyword. */
  Group: F + 12,
  /** `new` keyword in creation messages. */
  New: F + 13,
  /** `return` keyword in reply messages. */
  Return: F + 14,
  /** `if` keyword. */
  If: F + 15,
  /** `else` keyword. */
  Else: F + 16,
  /** `while` keyword. */
  While: F + 17,
  /** `for` keyword. */
  For: F + 18,
  /** `forEach` or `foreach` keyword. */
  ForEach: F + 19,
  /** `loop` keyword. */
  Loop: F + 20,
  /** `opt` keyword. */
  Opt: F + 21,
  /** `par` keyword. */
  Par: F + 22,
  /** `try` keyword. */
  Try: F + 23,
  /** `catch` keyword. */
  Catch: F + 24,
  /** `finally` keyword. */
  Finally: F + 25,
  /** `critical` keyword. */
  Critical: F + 26,
  /** `section` or `frame` keyword. */
  Section: F + 27,
  /** `ref` keyword. */
  Ref: F + 28,
  /** `const`, `readonly`, `static`, `await`. */
  Modifier: F + 29,
  /** `true`, `false`, `null`, `nil`. */
  Literal: F + 30,
  /** `-->` dashed return arrow. */
  ReturnArrow: F + 31,
  /** `->` async or explicit-sender arrow. */
  Arrow: F + 32,
  /** Expression operator (`==`, `!=`, `<=`, `>=`, `&&`, `||`, `<`, `>`, `!`, `+`, `-`, `*`, `/`, `%`). */
  Op: F + 33,
  /** `=` assignment operator. */
  Equals: F + 34,
  /** `{`. */
  LBrace: F + 35,
  /** `}`. */
  RBrace: F + 36,
  /** `(`. */
  LParen: F + 37,
  /** `)`. */
  RParen: F + 38,
  /** `.`. */
  Dot: F + 39,
  /** `,`. */
  Comma: F + 40,
  /** `:`. */
  Colon: F + 41,
  /** `;`. */
  Semi: F + 42,
  /** Async message text after `:` to the end of the line. */
  AsyncText: F + 43,
  /** `"…"` quoted string. */
  String: F + 44,
  /** Numeric literal. */
  Number: F + 45,
  /** Identifier (participant, method, variable, type). */
  Ident: F + 46,
  /** `[rocket]` emoji shortcode before a name (skipped as trivia; the parser looks it up). */
  Emoji: F + 47,
} as const;

/** Trivia skipped automatically by the ZenUML parser (`%%` comments, block comments, directives, spaces). */
export const ZENUML_TRIVIA = /* @__PURE__ */ kindSet(
  Kind.Comment,
  Kind.Directive,
  Kind.Space,
  T.Emoji
);

const ROOT_BOUNDARIES = /* @__PURE__ */ kindSet(T.Catch, T.Finally, T.RBrace);

/** Unpaired braces and exception boundaries, excluding tokens inside arguments. */
export function unmatchedClosingBraces(tokens: TokenStream, start: number): number[] {
  const closers: number[] = [];
  let depth = 0,
    parens = 0;
  for (let index = start; index < tokens.length; index++) {
    const kind = tokens.kind[index]!;
    if (kind === T.LParen) parens++;
    if (parens > 0) {
      if (kind === T.RParen) parens--;
      continue;
    }
    if (depth === 0 && ROOT_BOUNDARIES[kind] === 1) {
      closers.push(index);
      continue;
    }
    if (kind === T.LBrace) depth++;
    if (kind === T.RBrace) depth--;
  }
  return closers;
}
