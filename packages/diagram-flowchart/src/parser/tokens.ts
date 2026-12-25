/**
 * Flowchart token kinds. They mirror the terminals of v12's `flow.jison`, so the lexer can
 * be checked token by token against it. Kinds are plain numbers (TS enums are banned).
 */
import { FIRST_DIAGRAM_KIND } from '@mermaid-js/core/parser-kit';

const F = FIRST_DIAGRAM_KIND;

/** Space-separated words as a union of string literal types. */
export type Words<S extends string, A = never> = S extends `${infer W} ${infer R}`
  ? Words<R, A | W>
  : A | S;

/**
 * The kinds in order from `FIRST_DIAGRAM_KIND`, as one string of single-space-separated names:
 * it packs smaller in the bundle than an object literal. Append new kinds at the end. The
 * grammar generator reads this string (`kindKeys` in tools/gen-grammar). Notes on some:
 * - `Space`: significant blanks (jison `SPACE`); line breaks use the shared `Kind.Newline`.
 * - `Eof`: jison's `EOF` token: the end of the text, reached in the initial state. A separator.
 * - `ShapeDataEnd`: the `}` closing shape data (jison drops it).
 * - `ClickKeyword`: the `click` keyword of a click statement (jison returns no token for it:
 *   its `CLICK` is the node id after it). The parser skips it as trivia.
 * - `Embed`: `mermaid` opening an embedded diagram block (ADR-15): only on a line ending in `{`.
 * - `EmbedOpen`: the `{` ending a block's opening line.
 * - `EmbedBody`: a block's body, verbatim: from the line after the opener to its closing line.
 * - `EmbedEnd`: the `}` that closes a block, first on its line.
 * - `Note`: `note right of`, `left of`, `top of` or `bottom of`, only at the start of a statement.
 * - `NoteText`: a note's text, verbatim: its `:` and the rest of the line, or the lines up to its
 *   `end note` (`NoteEnd`).
 */
const NAMES =
  'AccTitle AccTitleValue AccDescr AccDescrValue AccDescrMultilineValue ShapeData CallbackName CallbackArgs MdStr Str Style Default LinkStyle Interpolate ClassDef Class Href Click Graph Subgraph End LinkTarget NoDir Dir DirectionTB DirectionBT DirectionRL DirectionLR DirectionTD LinkId Num Brkt StyleSeparator Colon Amp Semi Comma Mult Link StartLink EdgeText EllipseEnd Text EllipseStart StadiumEnd StadiumStart SubroutineEnd SubroutineStart VertexWithPropsStart TagEnd CylinderEnd CylinderStart DoubleCircleEnd DoubleCircleStart TrapEnd InvTrapEnd TrapStart InvTrapStart TagStart Up Sep Down NodeString Minus UnicodeText Pipe PE PS SQE SQS DiamondStop DiamondStart Space Eof ShapeDataEnd ClickKeyword Embed EmbedOpen EmbedBody EmbedEnd Note NoteText NoteEnd';

export const T = Object.fromEntries(NAMES.split(' ').map((n, i) => [n, F + i])) as Readonly<
  Record<Words<typeof NAMES>, number>
>;
