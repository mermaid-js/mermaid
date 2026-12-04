/**
 * AST node and result types with optional `&anchor` and `*alias` support for `@mermaid-js/diagram-json`,
 * plus cycle- and DAG-bounded mapping-key coercion (`keyString`). Imports only `@mermaid-js/core/parser-kit`
 * and `@mermaid-js/core/preprocess` (R-LANG-8).
 */
import type { Range } from '@mermaid-js/core/parser-kit';
import type {
  YamlMapNode as CoreYamlMapNode,
  YamlOptions,
  YamlResult,
  YamlScalarNode as CoreYamlScalarNode,
  YamlSeqNode as CoreYamlSeqNode,
  YamlValue,
} from '@mermaid-js/core/preprocess';

/** Options of YAML-diagram tree mode: optional `&anchor`/`*alias` and duplicate-key support. */
export interface YamlTreeOptions extends YamlOptions {
  tree: true;
  /** Accept `&anchor` and `*alias` nodes in the tree (default `false`). */
  anchors?: boolean;
  /** Keep duplicate mapping keys in source order and warn instead of failing (default `false`). */
  duplicateKeys?: boolean;
}

/** A scalar node in tree mode, with an optional anchor name without `&`. */
export interface YamlScalarNode extends CoreYamlScalarNode {
  /** Anchor name without `&`, when anchored (`anchors: true`). */
  anchor?: string;
}

/** A block or flow sequence node in tree mode, with an optional anchor name without `&`. */
export interface YamlSeqNode extends Omit<CoreYamlSeqNode, 'items'> {
  items: YamlNode[];
  /** Anchor name without `&`, when anchored (`anchors: true`). */
  anchor?: string;
}

/** One mapping entry. `value` is missing when the value could not be read. */
export interface YamlPair {
  key: string;
  keyRange: Range;
  value?: YamlNode;
}

/** A block or flow mapping node in tree mode, with an optional anchor name without `&`. */
export interface YamlMapNode extends Omit<CoreYamlMapNode, 'pairs'> {
  pairs: YamlPair[];
  /** Anchor name without `&`, when anchored (`anchors: true`). */
  anchor?: string;
}

/** An alias (`*name`) referencing an earlier anchored node (`anchors: true`). */
export interface YamlAliasNode {
  kind: 'alias';
  /** Anchor name without `*`. */
  name: string;
  /** Anchored node this alias resolves to. */
  target: YamlNode;
  range: Range;
}

/** Tree node produced by `parseYamlDocument(..., { tree: true })`. */
export type YamlNode = YamlScalarNode | YamlSeqNode | YamlMapNode | YamlAliasNode;

/** Result of `parseYamlDocument(..., { tree: true })`. */
export interface YamlTreeResult extends YamlResult {
  value: YamlValue;
  root: YamlNode | null;
}

function joinKey(v: YamlValue, seen: Set<YamlValue>): string {
  if (typeof v !== 'object' || v === null) return String(v);
  if (!Array.isArray(v)) return '[object Object]';
  if (seen.has(v)) return '';
  seen.add(v);
  return v.map((item) => joinKey(item, seen)).join(',');
}

/** Convert any YAML mapping key value to string, bounded on cyclic and DAG sequences. */
export function keyString(v: YamlValue): string {
  return typeof v === 'object' && v !== null ? joinKey(v, new Set()) : String(v);
}
