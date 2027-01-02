/**
 * What the YAML reader (`yaml.ts`) returns: the value, and the node tree of its tree mode
 * (`parseYaml(src, { tree: true })`, R-LANG-5) with every key and value's range into the
 * original source. Also the flow collection the reader builds both in. Imports no reader code,
 * so the reader imports this module and not the other way round.
 */
import type { Diagnostic } from '../parser-kit/diagnostics.ts';
import type { Range } from '../parser-kit/positions.ts';

export type YamlValue = null | boolean | number | string | YamlValue[] | YamlMap;
export interface YamlMap {
  [key: string]: YamlValue;
}

export interface YamlOptions {
  /** Offset where the YAML text starts (default 0). */
  start?: number;
  /** Offset where the YAML text ends (default `src.length`). */
  end?: number;
  /** Indent stripped from the start of every line that has it (front matter inside an indented fence). */
  indent?: string;
}

export interface YamlResult {
  /** The document, or `null` when it is empty or has an error. */
  value: YamlValue;
  /** At most one error (the read stops there), plus warnings. Ranges are offsets into `src`. */
  diagnostics: Diagnostic[];
}

/** Options of the editor mode: the result also has the node tree. */
export interface YamlTreeOptions extends YamlOptions {
  tree: true;
}

export interface YamlTreeResult extends YamlResult {
  /** The document as read: in tree mode, what could be read around the errors. */
  value: YamlValue;
  /** The node tree, or `null` when the document is empty or nothing could be read. */
  root: YamlNode | null;
}

/** Thrown inside the reader and turned into a diagnostic. Not an Error: no stack trace. */
export class YamlError {
  constructor(
    readonly code: string,
    readonly message: string,
    readonly start: number,
    readonly end: number
  ) {}
}

/** A YAML mapping (not null, an array or a scalar). */
export function isYamlMap(value: YamlValue | undefined): value is YamlMap {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** How a scalar is written in the source. */
export type YamlScalarStyle = 'plain' | 'single' | 'double' | 'literal' | 'folded';

/** A scalar. An empty value (`key:`) is a plain `null` with an empty range where it would start. */
export interface YamlScalarNode {
  kind: 'scalar';
  value: null | boolean | number | string;
  style: YamlScalarStyle;
  range: Range;
}

/** A block (`- a`) or flow (`[a]`) sequence. */
export interface YamlSeqNode {
  kind: 'seq';
  flow: boolean;
  items: YamlNode[];
  range: Range;
}

/** A block (`a: 1`) or flow (`{a: 1}`) mapping, entries in source order. */
export interface YamlMapNode {
  kind: 'map';
  flow: boolean;
  pairs: YamlPair[];
  range: Range;
}

/** One mapping entry. `value` is missing when the value could not be read. */
export interface YamlPair {
  key: string;
  keyRange: Range;
  value?: YamlNode;
}

export type YamlNode = YamlScalarNode | YamlSeqNode | YamlMapNode;

/** A flow collection the reader (`yaml.ts`) is reading: its value, in tree mode its nodes. */
export interface FlowCollection {
  map: YamlMap;
  list: YamlValue[];
  pairs: YamlPair[] | undefined;
  items: YamlNode[] | undefined;
  /** The key of the mapping entry being read, once read (tree mode). */
  key?: YamlPair;
  /** In a sequence, the mapping of the pair being read, `[a: 1]`. */
  own?: FlowCollection;
}

/** The reader's start of a flow mapping (`map`) or sequence; `tree` keeps its nodes too. */
export function flowCollection(map: boolean, tree: boolean): FlowCollection {
  return {
    map: {},
    list: [],
    pairs: tree && map ? [] : undefined,
    items: tree && !map ? [] : undefined,
  };
}

/** After an error in an entry: a key read before it stays, without a value (a pair is stored last). */
export function keepKey(out: FlowCollection): void {
  const { key, pairs } = out.own ?? out;
  if (key) pairs?.push(key);
}
