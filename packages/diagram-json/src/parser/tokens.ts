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
  /** `classDef`, before class names and styles (#1525). */
  ClassDef: F + 14,
  /** `class`, before paths and a class name. */
  Class: F + 15,
  /** `style`, before a path and styles. */
  Style: F + 16,
  /** The names a `classDef` defines, `hot` or `hot,cold`: one token. */
  ClassNames: F + 17,
  /** The paths a `class` statement names, `fruits[1],address.city`: one token. */
  Paths: F + 18,
  /** The path a `style` statement names. */
  Path: F + 19,
  /** The class a `class` statement applies. */
  ClassName: F + 20,
  /** The styles of a `classDef` or `style`: the rest of the line, `fill:#f96,stroke:#333`. */
  Styles: F + 21,
  /** The path before `@{` in a fold, `fruits[2].nutrients@{ view: collapsed }` (#1527). */
  FoldPath: F + 22,
  /** The `@{ … }` of a fold, to its `}` or the end of the line. */
  FoldData: F + 23,
  /** `accTitle: …`, to a `%%` comment or the end of the line: one token. */
  AccTitle: F + 24,
  /** `accDescr: …`, or `accDescr { … }` over several lines: one token. */
  AccDescr: F + 25,
} as const;

/** Trivia for the JSON parser: `%%` comments and directives outside the JSON value. */
export const JSON_TRIVIA = /* @__PURE__ */ kindSet(Kind.Comment, Kind.Directive, Kind.Space);
