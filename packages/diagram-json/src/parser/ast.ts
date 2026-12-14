/**
 * JSON diagram AST (R-PARSE-8, DESIGN §4.2 adapted, spec #1519). Every node has a semantic id
 * and a range into the original source:
 *
 * | element                              | id                                   |
 * | ------------------------------------ | ------------------------------------ |
 * | `json` / `json-beta`                 | `header`                             |
 * | the JSON document                    | `$`                                  |
 * | the value of key `name` of the root  | `name`                               |
 * | a nested key, an array item          | `fruits[0].details`                  |
 * | a key that is not an identifier      | `["first name"]`, `address["zip"]`   |
 * | a key repeated in its object         | `name@2`, `name@3`, …                |
 * | a key with its value, `"name": …`    | `key:` and its value's id: `key:name` |
 * | the `n`th `direction` statement      | `direction:n`                        |
 * | the `n`th `classDef`, `class`, `style` | `classDef:n`, `class:n`, `style:n` |
 * | the `n`th `path@{ view: collapsed }` | `fold:n`                             |
 * | the `n`th `accTitle`, `accDescr`     | `accTitle:n`, `accDescr:n`           |
 *
 * The id of a value is its path (D793), as a `class` or `style` statement writes it. A path
 * names the first of a repeated key, so only the later ones take a suffix, and the values under
 * one go through it: `name@2.type`.
 */
import type { StyleSource } from '@mermaid-js/shared/ascii/style-sources';
import type { Dir } from '@mermaid-js/core/layout';
import type { AstNode, Range } from '@mermaid-js/core/parser-kit';

/** `json` or `json-beta`. */
export type JsonHeaderNode = AstNode<'Header'>;

/** `direction TB`: the layout direction (#1524). */
export interface JsonDirectionNode extends AstNode<'Direction'> {
  direction: Dir;
}

/** `classDef hot fill:#f96`, `class fruits[1] hot`, `style $ stroke:#333` (#1525). */
export interface JsonStyleNode extends AstNode<'ClassDef' | 'Class' | 'Style'> {
  styleSource: StyleSource;
}

/** `fruits[2].nutrients@{ view: collapsed }`: folds the value at the path (#1527, D796). */
export interface JsonFoldNode extends AstNode<'Fold'> {
  /** The path as the model writes it. */
  path: string;
}

/** `accTitle: …`, `accDescr: …` or `accDescr { … }`; `text` is the value as drawn. */
export interface JsonAccessibilityNode extends AstNode<'AccTitle' | 'AccDescr'> {
  text: string;
}

/** A string, a number, `true`, `false` or `null`. */
export type JsonScalarNode = AstNode<'String' | 'Number' | 'Boolean' | 'Null'>;

/** A YAML alias (`*name`). */
export type JsonAliasNode = AstNode<'Alias'>;

/** A key and its value. Its id is `key:` and the value's id; its range runs from the key to the value. */
export interface JsonMemberNode extends AstNode<'Member'> {
  /** The key, quotes included. */
  keyRange: Range;
  children: [JsonValueNode];
}

/** `{ … }`. */
export interface JsonObjectNode extends AstNode<'Object'> {
  children: JsonMemberNode[];
}

/** `[ … ]`. */
export interface JsonArrayNode extends AstNode<'Array'> {
  children: JsonValueNode[];
}

export type JsonValueNode = JsonScalarNode | JsonAliasNode | JsonObjectNode | JsonArrayNode;

export interface JsonDocument extends AstNode<'Document'> {
  children: (
    | JsonHeaderNode
    | JsonDirectionNode
    | JsonStyleNode
    | JsonFoldNode
    | JsonAccessibilityNode
    | JsonValueNode
  )[];
}
