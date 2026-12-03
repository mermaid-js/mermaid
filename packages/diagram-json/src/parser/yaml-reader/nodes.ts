/**
 * AST nodes, value types, options, and flow/root-tree builders for the YAML diagram reader
 * (D871). Imports only `@mermaid-js/core/parser-kit` (R-LANG-8).
 */
import type { Diagnostic, Range } from '@mermaid-js/core/parser-kit';

export type YamlValue = null | boolean | number | string | YamlValue[] | YamlMap;

export interface YamlMap {
  [key: string]: YamlValue;
}

export interface YamlOptions {
  /** Offset where the YAML text starts (default 0). */
  start?: number;
  /** Offset where the YAML text ends (default `src.length`). */
  end?: number;
  /** Indent stripped from the start of every line that has it. */
  indent?: string;
}

export interface YamlResult {
  /** The document, or `null` when it is empty or has an error. */
  value: YamlValue;
  /** At most one error in default mode, or recovered errors plus warnings in tree mode. */
  diagnostics: Diagnostic[];
}

/** Options of tree mode: the result also has the node tree. */
export interface YamlTreeOptions extends YamlOptions {
  tree: true;
  /** Accept `&anchor` and `*alias` nodes in the tree (default `false`). */
  anchors?: boolean;
}

export interface YamlTreeResult extends YamlResult {
  /** The document as read: in tree mode, what could be read around the errors. */
  value: YamlValue;
  /** The node tree, or `null` when the document is empty or nothing could be read. */
  root: YamlNode | null;
}

/** How a scalar is written in the source. */
export type YamlScalarStyle = 'plain' | 'single' | 'double' | 'literal' | 'folded';

/** A scalar. An empty value (`key:`) is a plain `null` with an empty range where it would start. */
export interface YamlScalarNode {
  kind: 'scalar';
  value: null | boolean | number | string;
  style: YamlScalarStyle;
  /** Anchor name without `&`, when anchored (`anchors: true`). */
  anchor?: string;
  range: Range;
}

/** A block (`- a`) or flow (`[a]`) sequence. */
export interface YamlSeqNode {
  kind: 'seq';
  flow: boolean;
  items: YamlNode[];
  /** Anchor name without `&`, when anchored (`anchors: true`). */
  anchor?: string;
  range: Range;
}

/** A block (`a: 1`) or flow (`{a: 1}`) mapping, entries in source order. */
export interface YamlMapNode {
  kind: 'map';
  flow: boolean;
  pairs: YamlPair[];
  /** Anchor name without `&`, when anchored (`anchors: true`). */
  anchor?: string;
  range: Range;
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

/** One mapping entry. `value` is missing when the value could not be read. */
export interface YamlPair {
  key: string;
  keyRange: Range;
  value?: YamlNode;
}

export type YamlNode = YamlScalarNode | YamlSeqNode | YamlMapNode | YamlAliasNode;

/** A flow collection the reader is reading: its value, and in tree mode its nodes. */
export interface FlowCollection {
  map: YamlMap;
  list: YamlValue[];
  pairs: YamlPair[] | undefined;
  items: YamlNode[] | undefined;
  /** The key of the mapping entry being read, once read (tree mode). */
  key?: YamlPair;
}

/** Create the accumulator for a flow mapping (`map`) or sequence (`!map`). */
export function flowCollection(map: boolean, tree: boolean): FlowCollection {
  return {
    map: {},
    list: [],
    pairs: tree && map ? [] : undefined,
    items: tree && !map ? [] : undefined,
  };
}

/** Create the node of a flow collection before its entries are read (so cycles can target it). */
export function makeFlowNode(
  out: FlowCollection,
  start: number,
  anchor?: string
): YamlMapNode | YamlSeqNode | undefined {
  if (!out.pairs && !out.items) return undefined;
  const range = { start, end: start };
  const node: YamlMapNode | YamlSeqNode = out.pairs
    ? { kind: 'map', flow: true, pairs: out.pairs, range }
    : { kind: 'seq', flow: true, items: out.items ?? [], range };
  if (anchor !== undefined) node.anchor = anchor;
  return node;
}

/** Merge `pair` of a later root mapping (`from`) into `map`/`root`, reporting duplicates. */
export function mergeRootPair(
  map: YamlMap,
  root: YamlMapNode,
  pair: YamlPair,
  from: YamlMap,
  onDuplicate: (key: string, start: number, end: number) => void
): void {
  root.range.end = Math.max(root.range.end, pair.value?.range.end ?? pair.keyRange.end);
  if (Object.hasOwn(map, pair.key)) {
    onDuplicate(pair.key, pair.keyRange.start, pair.keyRange.end);
    root.pairs.push({ key: pair.key, keyRange: pair.keyRange });
    return;
  }
  if (pair.value && Object.hasOwn(from, pair.key)) map[pair.key] = from[pair.key] ?? null;
  root.pairs.push(pair);
}

function joinKey(v: YamlValue, seen: Set<YamlValue>): string {
  if (typeof v !== 'object' || v === null) return String(v);
  if (!Array.isArray(v)) return '[object Object]';
  if (seen.has(v)) return '';
  seen.add(v);
  return v.map((item) => joinKey(item, seen)).join(',');
}

/** Convert any YAML value to its mapping-key string form (bounded on cycles and DAGs). */
export function keyString(v: YamlValue): string {
  return typeof v === 'object' && v !== null ? joinKey(v, new Set()) : String(v);
}

/** Internal parse error carrying diagnostic code and byte range in the input. */
export class YamlError extends Error {
  constructor(
    readonly code: string,
    reason: string,
    readonly start: number,
    readonly end: number
  ) {
    super(reason);
  }
}
