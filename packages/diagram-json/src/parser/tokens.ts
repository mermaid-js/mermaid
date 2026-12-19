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

/**
 * YAML diagram token kinds (`grammar/yaml.ebnf`, #1633): shares the header and pre-body
 * statement kinds with {@link T}, plus the YAML body token kinds starting past {@link T}.
 */
export const YamlKind = {
  /** The `yaml` or `yaml-beta` header. */
  Header: T.Header,
  LBrace: T.LBrace,
  RBrace: T.RBrace,
  LBracket: T.LBracket,
  RBracket: T.RBracket,
  Colon: T.Colon,
  Comma: T.Comma,
  String: T.String,
  Number: T.Number,
  True: T.True,
  False: T.False,
  Null: T.Null,
  Direction: T.Direction,
  DirectionValue: T.DirectionValue,
  ClassDef: T.ClassDef,
  Class: T.Class,
  Style: T.Style,
  ClassNames: T.ClassNames,
  Paths: T.Paths,
  Path: T.Path,
  ClassName: T.ClassName,
  Styles: T.Styles,
  FoldPath: T.FoldPath,
  FoldData: T.FoldData,
  AccTitle: T.AccTitle,
  AccDescr: T.AccDescr,
  /** `---` or `...` document marker at the start of a YAML body line. */
  DocMarker: F + 26,
  /** `# …` comment in the YAML body. */
  YamlComment: F + 27,
  /** `-` opening a block sequence item. */
  SeqDash: F + 28,
  /** Plain mapping key before `:`. */
  YamlKey: F + 29,
  /** `|` or `>` block scalar header, with optional chomping/indent indicators. */
  BlockHeader: F + 30,
  /** `&name` anchor on a YAML node. */
  Anchor: F + 31,
  /** `*name` alias referencing an anchored node. */
  Alias: F + 32,
  /** An unquoted plain scalar string in the YAML body. */
  PlainScalar: F + 33,
} as const;

/** Trivia for the YAML parser: `%%` comments/directives before body and `#` comments in body. */
export const YAML_TRIVIA = /* @__PURE__ */ kindSet(
  Kind.Comment,
  Kind.Directive,
  Kind.Space,
  YamlKind.YamlComment
);
