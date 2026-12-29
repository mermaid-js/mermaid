import { labelRanges, setLabel, trimmedRange } from '@mermaid-js/core/parser-kit';
import type { ParseState } from '@mermaid-js/core/parser-kit';
import { JSON_DUPLICATE_KEY } from '../codes.ts';
import type { JsonMember, JsonObject, JsonScalar, JsonValue } from '../model.ts';
import type { JsonArrayNode, JsonMemberNode, JsonObjectNode, JsonValueNode } from './ast.ts';
import { indexPath, keyPath } from './path.ts';
import type {
  YamlAliasNode,
  YamlMapNode,
  YamlNode,
  YamlScalarNode,
  YamlSeqNode,
} from './yaml-reader/index.ts';

export interface Place {
  readonly path: string;
  readonly ast: string;
}

export interface Built<M extends JsonValue = JsonValue, A extends JsonValueNode = JsonValueNode> {
  readonly value: M;
  readonly node: A;
}

function setYamlStringLabel(strNode: JsonValueNode, src: string, node: YamlScalarNode): void {
  const { range, style } = node;
  if (style === 'literal' || style === 'folded') {
    const nl = src.indexOf('\n', range.start);
    const body =
      nl >= 0 && nl < range.end ? trimmedRange(src, { start: nl + 1, end: range.end }) : undefined;
    if (body) setLabel(strNode, body);
    return;
  }
  setLabel(strNode, labelRanges(src, range, { quotes: 'both', trim: true }));
}

function buildScalar(node: YamlScalarNode, src: string, { path, ast }: Place): Built {
  const { range, value } = node;
  if (value === null) {
    return { value: { type: 'null', path, ast, range }, node: { id: ast, type: 'Null', range } };
  }
  if (typeof value === 'boolean') {
    return {
      value: { type: 'boolean', value, path, ast, range },
      node: { id: ast, type: 'Boolean', range },
    };
  }
  if (typeof value === 'number') {
    const text = src.slice(range.start, range.end).trim() || String(value);
    return {
      value: { type: 'number', text, path, ast, range },
      node: { id: ast, type: 'Number', range },
    };
  }
  const strNode: JsonValueNode = { id: ast, type: 'String', range };
  setYamlStringLabel(strNode, src, node);
  return {
    value: {
      type: 'string',
      value,
      ...(node.style === 'literal' ? { multiline: true as const } : {}),
      path,
      ast,
      range,
    },
    node: strNode,
  };
}

function buildSeq(
  node: YamlSeqNode,
  src: string,
  place: Place,
  st: ParseState,
  builtNodes: Map<YamlNode, string>
): Built<JsonValue & { type: 'array' }, JsonArrayNode> {
  builtNodes.set(node, place.ast);
  const span = st.beginStatement('array', node.range.start);
  const items: JsonValue[] = [];
  const children: JsonValueNode[] = [];
  for (const [i, item] of node.items.entries()) {
    const built = buildNode(
      item,
      src,
      { path: indexPath(place.path, i), ast: indexPath(place.ast, i) },
      st,
      builtNodes
    );
    items.push(built.value);
    children.push(built.node);
  }
  st.endStatement(span, node.range.end);
  return {
    value: { type: 'array', items, path: place.path, ast: place.ast, range: node.range },
    node: { id: place.ast, type: 'Array', range: node.range, children },
  };
}

function buildMap(
  node: YamlMapNode,
  src: string,
  place: Place,
  st: ParseState,
  builtNodes: Map<YamlNode, string>
): Built<JsonObject, JsonObjectNode> {
  builtNodes.set(node, place.ast);
  const span = st.beginStatement('object', node.range.start);
  const members: JsonMember[] = [];
  const children: JsonMemberNode[] = [];
  const seen = new Map<string, number>();
  for (const pair of node.pairs) {
    if (!pair.value) continue;
    const n = (seen.get(pair.key) ?? 0) + 1;
    seen.set(pair.key, n);
    if (n > 1) {
      st.diagnostics.warning(
        JSON_DUPLICATE_KEY,
        `The key "${pair.key}" is used more than once; every row is drawn.`,
        pair.keyRange
      );
    }
    const path = keyPath(place.path, pair.key);
    const id = keyPath(place.ast, pair.key);
    const ast = n === 1 ? id : `${id}@${n}`;
    const child = buildNode(pair.value, src, { path, ast }, st, builtNodes);
    members.push({ key: pair.key, keyRange: pair.keyRange, value: child.value });
    const memberNode: JsonMemberNode = {
      id: `key:${ast}`,
      type: 'Member',
      range: { start: pair.keyRange.start, end: child.node.range.end },
      keyRange: pair.keyRange,
      children: [child.node],
    };
    setLabel(memberNode, labelRanges(src, pair.keyRange, { quotes: 'both', trim: true }));
    children.push(memberNode);
  }
  st.endStatement(span, node.range.end);
  return {
    value: { type: 'object', members, path: place.path, ast: place.ast, range: node.range },
    node: { id: place.ast, type: 'Object', range: node.range, children },
  };
}

function buildAlias(
  node: YamlAliasNode,
  src: string,
  place: Place,
  st: ParseState,
  builtNodes: Map<YamlNode, string>
): Built {
  if (node.target.kind === 'scalar') {
    const targetAst = builtNodes.get(node.target) ?? place.ast;
    const scalar = buildScalar(node.target, src, { path: place.path, ast: targetAst })
      .value as JsonScalar;
    return {
      value: {
        type: 'alias',
        name: node.name,
        target: targetAst,
        scalar,
        path: place.path,
        ast: place.ast,
        range: node.range,
      },
      node: { id: place.ast, type: 'Alias', range: node.range },
    };
  }
  const target = builtNodes.get(node.target);
  if (target === undefined) return buildNode(node.target, src, place, st, builtNodes);
  return {
    value: {
      type: 'alias',
      name: node.name,
      target,
      path: place.path,
      ast: place.ast,
      range: node.range,
    },
    node: { id: place.ast, type: 'Alias', range: node.range },
  };
}

/** Build a diagram-json model value and AST node from a YAML reader node. */
export function buildNode(
  node: YamlNode,
  src: string,
  place: Place,
  st: ParseState,
  builtNodes: Map<YamlNode, string>
): Built {
  if (node.kind === 'alias') return buildAlias(node, src, place, st, builtNodes);
  if (node.kind === 'scalar') {
    builtNodes.set(node, place.ast);
    return buildScalar(node, src, place);
  }
  if (node.kind === 'seq') return buildSeq(node, src, place, st, builtNodes);
  return buildMap(node, src, place, st, builtNodes);
}
