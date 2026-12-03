/**
 * Anchor (`&name`) and alias (`*name`) helpers for `parseYamlDocument(..., { tree: true, anchors: true })`.
 */
import type {
  FlowCollection,
  YamlMapNode,
  YamlNode,
  YamlScalarStyle,
  YamlSeqNode,
  YamlValue,
} from './nodes.ts';
import { makeFlowNode } from './nodes.ts';
import { leading, refNameEnd } from './text.ts';

export const DUP_ANCHOR = 'duplication of an anchor property';

export interface AnchorEntry {
  value: YamlValue;
  node: YamlNode;
}

export interface AnchorHost {
  readonly src: string;
  readonly lines: readonly string[];
  readonly at: readonly number[];
  readonly anchors: Map<string, AnchorEntry> | undefined;
  node: YamlNode | undefined;
  fail(message: string, start: number, end?: number): never;
  printable(start: number, end: number): void;
  leaf(value: YamlValue, start: number, end: number, style: YamlScalarStyle): void;
}

export function readRef(
  h: AnchorHost,
  pos: number,
  limit: number,
  kind: 'anchor' | 'alias'
): [string, number] {
  const end = refNameEnd(h.src, pos, limit);
  if (end === pos + 1) h.fail(`name of an ${kind} node must contain at least one character`, pos);
  h.printable(pos + 1, end);
  return [h.src.slice(pos + 1, end), end];
}

export function setAnchor(
  h: AnchorHost,
  anchor: string | undefined,
  value: YamlValue,
  node: YamlNode | undefined = h.node
): void {
  if (anchor === undefined || !node || node.kind === 'alias') return;
  node.anchor = anchor;
  h.anchors?.set(anchor, { value, node });
}

export function resolveAlias(
  h: AnchorHost,
  pos: number,
  limit: number,
  anchor?: string
): [YamlValue, number] {
  if (anchor !== undefined) h.fail('alias node should not have any properties', pos);
  const [name, end] = readRef(h, pos, limit, 'alias');
  const entry = h.anchors?.get(name);
  if (!entry) h.fail(`unidentified alias \`${name}\``, pos, end);
  h.node = { kind: 'alias', name, target: entry.node, range: { start: pos, end } };
  return [entry.value, end];
}

export function emptyAnchor(h: AnchorHost, anchor: string | undefined, at: number): YamlValue {
  if (anchor !== undefined) {
    h.leaf(null, at, at, 'plain');
    setAnchor(h, anchor, null);
  }
  return null;
}

export function entryAnchor(
  h: AnchorHost,
  rest: string,
  at: number,
  lineIdx: number
): [string | undefined, string, number, number] {
  if (!h.anchors || !rest.startsWith('&')) return [undefined, rest, at, at];
  const endPos = (h.at[lineIdx] ?? 0) + (h.lines[lineIdx] ?? '').length;
  const [name, end] = readRef(h, at, endPos, 'anchor');
  const after = h.src.slice(end, endPos);
  return [name, after, end + leading(after), end];
}

export function startFlow(
  h: AnchorHost,
  out: FlowCollection,
  open: number,
  value: YamlValue,
  anchor?: string
): YamlMapNode | YamlSeqNode | undefined {
  const node = makeFlowNode(out, open, anchor);
  if (anchor !== undefined && node) h.anchors?.set(anchor, { value, node });
  return node;
}

export function finishFlow(
  h: AnchorHost,
  node: YamlMapNode | YamlSeqNode | undefined,
  end: number
): void {
  if (!node) return;
  node.range.end = end;
  h.node = node;
}
