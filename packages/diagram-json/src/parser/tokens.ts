/**
 * JSON diagram token kinds (spec #1519, D793): the header, the six structural characters of
 * RFC 8259, its strings, numbers and literal names, and the words of the statements. Kinds are plain numbers (TS enums are
 * banned).
 */
import { FIRST_DIAGRAM_KIND, Kind, kindSet } from '@mermaid-js/core/parser-kit';

const F = FIRST_DIAGRAM_KIND;

export const T = {
  /** The `json` or `json-beta` header. */
  Header: F,
  /** `{`. */
  LBrace: F + 1,
  /** `}`. */
  RBrace: F + 2,
  /** `[`. */
  LBracket: F + 3,
  /** `]`. */
  RBracket: F + 4,
  /** `:`, between a key and its value. */
  Colon: F + 5,
  /** `,`, between members or items. */
  Comma: F + 6,
  /** A `"…"` string, quotes included: a key or a value. */
  String: F + 7,
  /** A number, as written. */
  Number: F + 8,
  /** `true`. */
  True: F + 9,
  /** `false`. */
  False: F + 10,
  /** `null`. */
  Null: F + 11,
  /** `direction`, before `TB`, `BT`, `LR` or `RL` (#1524). */
  Direction: F + 12,
  /** `TB`, `BT`, `LR` or `RL`: the value of a `direction` statement. */
  DirectionValue: F + 13,
} as const;

/** Trivia for the JSON parser: `%%` comments and directives outside the JSON value. */
export const JSON_TRIVIA = /* @__PURE__ */ kindSet(Kind.Comment, Kind.Directive, Kind.Space);
