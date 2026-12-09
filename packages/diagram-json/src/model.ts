/**
 * The JSON diagram model (spec #1519, D793): what the parser produces and the layout and the
 * renderer read. Plain data (R-ARCH-7). Every value keeps its path, which is also its
 * AST id, and its range in the source.
 */
import type { Dir } from '@mermaid-js/core/layout';
import type { Diagnostic, Range } from '@mermaid-js/core/parser-kit';

/** What every value has. */
export interface JsonValueBase {
  /** The value's path (D793): `$` for the document, then `fruits[0].details`. */
  readonly path: string;
  /** The value's AST id: its path, with `@n` on the later ones of a repeated key. */
  readonly ast: string;
  readonly range: Range;
}

export interface JsonString extends JsonValueBase {
  readonly type: 'string';
  /** The string's text, escapes decoded. */
  readonly value: string;
  /**
   * Whether line breaks in `value` are drawn as separate lines (YAML literal blocks `|`, `|-`,
   * `|+`; D869). JSON strings leave this unset and escape line breaks as `\n`.
   */
  readonly multiline?: true;
}

export interface JsonNumber extends JsonValueBase {
  readonly type: 'number';
  /** The number as written (`1.0`, `1e3`): it is drawn as the author wrote it. */
  readonly text: string;
}

export interface JsonBoolean extends JsonValueBase {
  readonly type: 'boolean';
  readonly value: boolean;
}

export interface JsonNull extends JsonValueBase {
  readonly type: 'null';
}

export interface JsonMember {
  /** The key, escapes decoded. */
  readonly key: string;
  readonly keyRange: Range;
  readonly value: JsonValue;
}

export interface JsonObject extends JsonValueBase {
  readonly type: 'object';
  /** In source order; a repeated key is kept (D793). */
  readonly members: readonly JsonMember[];
}

export interface JsonArray extends JsonValueBase {
  readonly type: 'array';
  readonly items: readonly JsonValue[];
}

/** A YAML alias `*name` referencing an earlier anchored node (D870). */
export interface JsonAlias extends JsonValueBase {
  readonly type: 'alias';
  /** The anchor name without `*`. */
  readonly name: string;
  /** The AST id of the anchored node. */
  readonly target: string;
  /** The anchored scalar when the anchor sits on a scalar (which has no box). */
  readonly scalar?: JsonScalar;
}

export type JsonScalar = JsonString | JsonNumber | JsonBoolean | JsonNull;
export type JsonValue = JsonScalar | JsonObject | JsonArray | JsonAlias;

/** `classDef name styles` (#1525): a repeat of the name adds its styles. */
export interface JsonClassDef {
  readonly name: string;
  /** The declarations as written, `fill:#f96`, in order. */
  readonly styles: readonly string[];
}

/**
 * A value that `class` or `style` names (#1525): its classes and its own styles, in statement
 * order. Whether that is a box or a row is the view's to say (D793).
 */
export interface JsonStyled {
  /** The value's AST id: a path names the first of a repeated key. */
  readonly ast: string;
  readonly classes: readonly string[];
  readonly styles: readonly string[];
}

export interface JsonModel {
  /** The document; absent when the text has none or it did not parse. */
  readonly root?: JsonValue;
  /** The front-matter `title`: the root box's header (D793). */
  readonly title?: string;
  /** The `direction` statement's value, the last one's; `LR` without one (#1524). */
  readonly direction: Dir;
  /** The `classDef` statements, one per name, in the order the names first appear. */
  readonly classDefs: readonly JsonClassDef[];
  /** The values `class` and `style` name, in the order they are first named. */
  readonly styled: readonly JsonStyled[];
  /**
   * The AST ids of the objects and arrays a `path@{ view: collapsed }` folds (#1527, D796), in
   * the order they are first folded. Plain data, as a folded block's `folded` flag is: what is
   * drawn folded is this list and `json.collapseDepth` together (`layout/boxes.ts`).
   */
  readonly folded: readonly string[];
  /**
   * The AST ids of the objects and arrays a `path@{ view: expanded }` keeps open under
   * `json.collapseDepth`, with everything below them (#1528, D831). A value is in one list only:
   * the last statement for it wins.
   */
  readonly expanded: readonly string[];
  readonly accTitle: string;
  readonly accDescr: string;
  /** Warning diagnostics of the parse (also in `ParseResult.diagnostics`). */
  readonly warnings: readonly Diagnostic[];
}
