/**
 * YAML-diagram document reader extending core's {@link YamlReader} with optional `&anchor` and
 * `*alias` resolution (`tree: true, anchors: true`, D871). Imports only `@mermaid-js/core/parser-kit`
 * and `@mermaid-js/core/preprocess` (R-LANG-8).
 */
import { Diagnostics } from '@mermaid-js/core/parser-kit';
import {
  YamlReader,
  isSeqItem,
  isSpaceOrBreak,
  leading,
  splitKey,
  stripComment,
  trimBlanks,
} from '@mermaid-js/core/preprocess';
import type {
  YamlNode as CoreYamlNode,
  YamlOptions,
  YamlResult,
  YamlScalarStyle,
  YamlValue,
} from '@mermaid-js/core/preprocess';
import { keyString } from './nodes.ts';
import type { YamlAliasNode, YamlNode, YamlTreeOptions, YamlTreeResult } from './nodes.ts';

const RE_FLOW_IND = /[,[\]{}]/;
const DUP_ANCHOR = 'duplication of an anchor property';
const ALIAS_PROPS = 'alias node should not have any properties';

interface AnchorEntry {
  value: YamlValue;
  node: YamlNode;
}

interface PendingAnchor {
  name: string;
  end: number;
}

function refNameEnd(s: string, pos: number, limit: number): number {
  let end = pos + 1;
  while (end < limit && !isSpaceOrBreak(s[end]) && !RE_FLOW_IND.test(s[end] ?? '')) end++;
  return end;
}

/**
 * {@link YamlReader} subclass for tree mode, optionally keeping duplicate mapping keys in source
 * order with a warning diagnostic (`duplicateKeys: true`) instead of failing.
 */
class DuplicateYamlReader extends YamlReader {
  private readonly dupStarts = new Set<number>();

  constructor(
    src: string,
    start: number,
    end: number,
    indent: string,
    diagnostics: Diagnostics,
    private readonly duplicateKeys = false
  ) {
    super(src, start, end, indent, diagnostics, true);
  }

  protected override onDup(key: string, start: number, end: number, fatal: boolean): boolean {
    if (!this.duplicateKeys) return super.onDup(key, start, end, fatal);
    if (!this.dupStarts.has(start)) {
      this.dupStarts.add(start);
      this.diagnostics.warning('YAML_DUPLICATE_KEY', `Duplicate mapping key \`${key}\`.`, {
        start,
        end,
      });
    }
    return true;
  }

  override readTree(): YamlValue {
    this.dupStarts.clear();
    return super.readTree();
  }
}

/**
 * {@link DuplicateYamlReader} subclass supporting `&anchor` definitions (on mappings, sequences,
 * and scalars), `*alias` references (including cycles and serialization-order redefinition), and
 * tag (`!`) diagnostics in tree mode.
 */
class AnchorYamlReader extends DuplicateYamlReader {
  private readonly anchors = new Map<string, AnchorEntry>();
  private pending: PendingAnchor | undefined;

  constructor(
    src: string,
    start: number,
    end: number,
    indent: string,
    diagnostics: Diagnostics,
    duplicateKeys = false
  ) {
    super(src, start, end, indent, diagnostics, duplicateKeys);
  }

  private consumePending(): PendingAnchor | undefined {
    const pending = this.pending;
    this.pending = undefined;
    return pending;
  }

  private readRef(pos: number, limit: number, kind: 'anchor' | 'alias'): [string, number] {
    const end = refNameEnd(this.src, pos, limit);
    if (end === pos + 1)
      this.fail(`name of an ${kind} node must contain at least one character`, pos);
    this.printable(pos + 1, end);
    return [this.src.slice(pos + 1, end), end];
  }

  private takeAnchor(pos: number, limit: number): [PendingAnchor, number] {
    if (this.pending) this.fail(DUP_ANCHOR, pos);
    const [name, end] = this.readRef(pos, limit, 'anchor');
    return [{ name, end }, end];
  }

  private saveAnchor(name: string, value: YamlValue, node: YamlNode): void {
    if (node.kind === 'alias') return;
    node.anchor = name;
    this.anchors.set(name, { value, node });
  }

  private emptyScalarAnchor(anchor: PendingAnchor): null {
    super.leaf(null, anchor.end, anchor.end, 'plain');
    this.saveAnchor(anchor.name, null, this.node as YamlNode);
    return null;
  }

  private resolveAlias(pos: number, limit: number): [YamlValue, number] {
    if (this.pending) this.fail(ALIAS_PROPS, pos);
    const [name, end] = this.readRef(pos, limit, 'alias');
    const entry = this.anchors.get(name);
    if (!entry) this.fail(`unidentified alias \`${name}\``, pos, end);
    const alias: YamlAliasNode = {
      kind: 'alias',
      name,
      target: entry.node,
      range: { start: pos, end },
    };
    this.node = alias as unknown as CoreYamlNode;
    return [entry.value, end];
  }

  override fail(message: string, start: number, end?: number, code?: string): never {
    this.pending = undefined;
    return super.fail(message, start, end, code);
  }

  protected override onTag(at: number): never {
    this.fail('tags (`!`) are not supported', at);
  }

  protected override keyName(key: YamlValue): string {
    return keyString(key);
  }

  protected override flowAt(from: number): number {
    if (this.src[from] !== '&') return from;
    return this.skip(refNameEnd(this.src, from, this.end), this.end);
  }

  protected override bind<T extends CoreYamlNode>(value: YamlValue, node: T): T {
    const pending = this.consumePending();
    if (pending) this.saveAnchor(pending.name, value, node as YamlNode);
    return node;
  }

  override leaf(value: YamlValue, start: number, end: number, style: YamlScalarStyle): void {
    super.leaf(value, start, end, style);
    const pending = this.consumePending();
    if (pending && this.node) this.saveAnchor(pending.name, value, this.node as YamlNode);
  }

  override flow(pos: number, limit: number, stops: string, depth: number): [YamlValue, number] {
    const at = this.skip(pos, limit);
    const ch = this.src[at];
    if (at >= limit) return super.flow(at, limit, stops, depth);
    if (ch === '*') return this.resolveAlias(at, limit);
    if (ch !== '&') return super.flow(at, limit, stops, depth);
    return this.flowAnchored(at, limit, stops, depth);
  }

  private flowAnchored(
    at: number,
    limit: number,
    stops: string,
    depth: number
  ): [YamlValue, number] {
    const [anchor, end] = this.takeAnchor(at, limit);
    const cur = this.skip(end, limit);
    const ch = cur < limit ? this.src[cur] : undefined;
    if (ch === '&') this.fail(DUP_ANCHOR, cur);
    if (ch === '*') this.fail(ALIAS_PROPS, cur);
    if (ch === undefined || stops.includes(ch)) return [this.emptyScalarAnchor(anchor), cur];
    this.pending = anchor;
    return super.flow(cur, limit, stops, depth);
  }

  override inlineValue(
    rest: string,
    at: number,
    indent: number,
    depth: number,
    afterKey = false
  ): YamlValue {
    if (rest.startsWith('&')) return this.inlineAnchored(rest, at, indent, depth, afterKey);
    if (rest.startsWith('*')) return this.inlineAlias(at);
    return super.inlineValue(rest, at, indent, depth, afterKey);
  }

  private inlineAlias(at: number): YamlValue {
    const [value, end] = this.resolveAlias(at, this.end);
    return this.endFlow(value, end);
  }

  private inlineAnchored(
    _rest: string,
    at: number,
    indent: number,
    depth: number,
    afterKey: boolean
  ): YamlValue {
    const lineEndPos = (this.at[this.i - 1] ?? 0) + (this.lines[this.i - 1] ?? '').length;
    const [anchor, end] = this.takeAnchor(at, lineEndPos);
    const after = this.src.slice(end, lineEndPos);
    const nextAt = end + leading(after);
    const nextRest = trimBlanks(after);
    if (nextRest.startsWith('&')) this.fail(DUP_ANCHOR, nextAt);
    if (trimBlanks(stripComment(nextRest)) === '') {
      return this.anchorBlockOrEmpty(anchor, indent, depth, afterKey);
    }
    this.pending = anchor;
    if (nextRest.startsWith('*')) return this.inlineAlias(nextAt);
    return super.inlineValue(nextRest, nextAt, indent, depth, afterKey);
  }

  private anchorBlockOrEmpty(
    anchor: PendingAnchor,
    indent: number,
    depth: number,
    afterKey: boolean
  ): YamlValue {
    this.skipBlank();
    const next = this.i < this.lines.length ? this.indent() : -1;
    const seq = afterKey && next >= 0 && isSeqItem((this.lines[this.i] ?? '').slice(next));
    if (next > indent || (seq && next === indent)) {
      this.pending = anchor;
      return this.block(seq ? indent : indent + 1, depth);
    }
    return this.emptyScalarAnchor(anchor);
  }

  override block(minIndent: number, depth: number): YamlValue {
    this.skipBlank();
    const out = this.lessIndented(minIndent, depth);
    if (out !== undefined) return out;
    const indent = this.indent(depth === 0);
    const line = (this.lines[this.i] ?? '').slice(indent);
    if (splitKey(line) === null && !isSeqItem(line) && line.startsWith('&')) {
      return this.blockAnchorLine(indent, depth, (this.at[this.i] ?? 0) + indent);
    }
    return super.block(minIndent, depth);
  }

  private lessIndented(minIndent: number, depth: number): YamlValue | undefined {
    if (this.i < this.lines.length && this.indent(depth === 0) >= minIndent) return undefined;
    const pending = this.consumePending();
    return pending ? this.emptyScalarAnchor(pending) : super.block(minIndent, depth);
  }

  private blockAnchorLine(indent: number, depth: number, lineAt: number): YamlValue {
    const lineEndPos = (this.at[this.i] ?? 0) + (this.lines[this.i] ?? '').length;
    const [anchor, end] = this.takeAnchor(lineAt, lineEndPos);
    if (trimBlanks(stripComment(this.src.slice(end, lineEndPos))) === '') {
      this.i++;
      this.pending = anchor;
      return this.block(indent, depth);
    }
    return super.block(indent, depth);
  }

  override readTree(): YamlValue {
    this.anchors.clear();
    this.pending = undefined;
    return super.readTree();
  }
}

/**
 * Read the YAML in `src` (or in `[options.start, options.end)` of it) with YAML 1.2 JSON schema
 * semantics. Never throws: errors come back as diagnostics with ranges into `src`.
 *
 * When `tree: true` is set, optional `anchors: true` resolves `&anchor` / `*alias` nodes and
 * `duplicateKeys: true` keeps duplicate mapping keys in source order with warning diagnostics.
 */
export function parseYamlDocument(src: string, options: YamlTreeOptions): YamlTreeResult;
export function parseYamlDocument(src: string, options?: YamlOptions): YamlResult;
export function parseYamlDocument(
  src: string,
  options: YamlOptions & { tree?: boolean; anchors?: boolean; duplicateKeys?: boolean } = {}
): YamlResult | YamlTreeResult {
  const start = options.start ?? 0;
  const end = options.end ?? src.length;
  const indent = options.indent ?? '';
  const diagnostics = new Diagnostics();
  const tree = options.tree === true;
  const duplicateKeys = tree && options.duplicateKeys === true;
  let reader: YamlReader;
  if (tree && options.anchors === true) {
    reader = new AnchorYamlReader(src, start, end, indent, diagnostics, duplicateKeys);
  } else if (duplicateKeys) {
    reader = new DuplicateYamlReader(src, start, end, indent, diagnostics, true);
  } else {
    reader = new YamlReader(src, start, end, indent, diagnostics, tree);
  }
  return reader.run() as YamlResult | YamlTreeResult;
}
