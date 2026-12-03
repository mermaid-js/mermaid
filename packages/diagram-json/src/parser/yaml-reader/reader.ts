/**
 * Extended YAML subset reader for `@mermaid-js/diagram-json` (D871).
 * Supports block/flow collections, quoted/plain/block scalars, editor tree mode (`tree: true`),
 * and optional `&anchor`/`*alias` resolution (`anchors: true`). Imports only `@mermaid-js/core/parser-kit`.
 */
import { CR, Diagnostics, LF, NUL, SPACE, TAB, lineEnd } from '@mermaid-js/core/parser-kit';
import {
  DUP_ANCHOR,
  emptyAnchor,
  entryAnchor,
  finishFlow,
  readRef,
  resolveAlias,
  setAnchor,
  startFlow,
} from './anchors.ts';
import type { AnchorEntry } from './anchors.ts';
import { flowCollection, keyString, mergeRootPair } from './nodes.ts';
import type {
  YamlMap,
  YamlMapNode,
  YamlNode,
  YamlOptions,
  YamlPair,
  YamlResult,
  YamlScalarNode,
  YamlScalarStyle,
  YamlSeqNode,
  YamlTreeOptions,
  YamlTreeResult,
  YamlValue,
} from './nodes.ts';
import { plainScalarValue, readBlockScalar, unescapeDouble } from './scalar.ts';
import {
  flowPlainStartError,
  flowResync,
  fold,
  isFlowPlainStop,
  isSeqItem,
  isSpaceOrBreak,
  leading,
  mappingIndicator,
  nonPrintable,
  plainStartReason,
  refNameEnd,
  splitKey,
  splitLines,
  stripComment,
  trimBack,
} from './text.ts';

/** Maximum nesting of collections. Deeper input is an error instead of a stack overflow. */
export const MAX_YAML_DEPTH = 64;

/** Keys that could reach an object prototype through a later merge. They are dropped. */
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

class YamlError extends Error {
  constructor(
    readonly code: string,
    reason: string,
    readonly start: number,
    readonly end: number
  ) {
    super(reason);
  }
}

const RE_SPACE = /\s/;
const RE_BLOCK_HEADER = /^[|>][-+0-9]*\s*(?:#.*)?$/;
const END_EXPECTED = 'end of the stream or a document separator is expected';
const RE_ANCHOR_ONLY = /^&\S+$/;
const NO_ANCHORS = 'tags, anchors and aliases (`!`, `&`, `*`) are not supported';

class Reader {
  readonly lines: string[];
  readonly at: number[];
  readonly raw: number[];
  i = 0;
  node: YamlNode | undefined;
  readonly errorLines = new Set<number>();
  rootFlow = false;
  readonly tree: boolean;
  readonly anchors: Map<string, AnchorEntry> | undefined;

  constructor(
    readonly src: string,
    readonly start: number,
    readonly end: number,
    indent: string,
    readonly diagnostics: Diagnostics,
    mode = 0
  ) {
    this.tree = mode > 0;
    this.anchors = mode > 1 ? new Map() : undefined;
    ({ lines: this.lines, at: this.at, raw: this.raw } = splitLines(src, start, end, indent));
  }

  leaf(value: YamlValue, start: number, end: number, style: YamlScalarStyle): void {
    this.node = {
      kind: 'scalar',
      value: value as YamlScalarNode['value'],
      style,
      range: { start, end },
    };
  }

  take(at: number): YamlNode {
    const node = this.node ?? {
      kind: 'scalar',
      value: null,
      style: 'plain',
      range: { start: at, end: at },
    };
    this.node = undefined;
    return node;
  }

  fail(message: string, start: number, end = start + 1, code = 'YAML_SYNTAX'): never {
    throw new YamlError(code, message, start, Math.max(end, start));
  }

  lineRange(i: number): [number, number] {
    const text = this.lines[i] ?? '';
    const at = this.at[i] ?? this.end;
    return [at + leading(text), at + text.length];
  }

  skipBlank(): void {
    while (this.i < this.lines.length) {
      const t = (this.lines[this.i] ?? '').trim();
      if (t !== '' && !t.startsWith('#') && (this.lines[this.i] ?? '') !== '---') break;
      this.i++;
    }
  }

  indent(root = false): number {
    const line = this.lines[this.i] ?? '';
    let k = 0;
    while (line[k] === ' ') k++;
    if (line[k] === '\t') {
      const text = line.trimStart();
      if (root && !isSeqItem(text) && splitKey(text) === null && !RE_BLOCK_HEADER.test(text)) {
        return leading(line);
      }
      this.fail('tabs are not allowed for indentation', (this.at[this.i] ?? 0) + k);
    }
    return k;
  }

  report(err: YamlError): number {
    let lo = 0;
    let hi = this.raw.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((this.raw[mid] ?? 0) <= err.start) lo = mid;
      else hi = mid - 1;
    }
    if (!this.errorLines.has(lo)) {
      this.errorLines.add(lo);
      this.diagnostics.error(err.code, `Invalid YAML: ${err.message}.`, {
        start: err.start,
        end: err.end,
      });
    }
    return lo;
  }

  resync(from: number, indent: number): void {
    this.i = from;
    while (this.i < this.lines.length) {
      const line = this.lines[this.i] ?? '';
      const c = line.trim()[0];
      if (c && c !== '#' && c !== '}' && c !== ']' && leading(line) <= indent) break;
      this.i++;
    }
  }

  lineOf(offset: number, from: number): number {
    let i = from;
    while (i + 1 < this.raw.length && (this.raw[i + 1] ?? Infinity) <= offset) i++;
    return i;
  }

  assign(target: YamlMap, key: string, value: YamlValue, start: number, end: number): boolean {
    if (UNSAFE_KEYS.has(key)) {
      this.diagnostics.warning(
        'YAML_UNSAFE_KEY',
        `The key \`${key}\` is not allowed and was ignored.`,
        { start, end }
      );
      return false;
    }
    if (Object.hasOwn(target, key)) this.fail(`duplicated mapping key \`${key}\``, start, end);
    target[key] = value;
    return true;
  }

  depth(depth: number, at: number): void {
    if (depth > MAX_YAML_DEPTH) {
      this.fail(`nesting is deeper than ${MAX_YAML_DEPTH} levels`, at, at + 1, 'YAML_TOO_DEEP');
    }
  }

  scalar(raw: string, at: number): YamlValue {
    return plainScalarValue(raw, NO_ANCHORS, (message) => this.fail(message, at));
  }

  unquoteDouble(body: string, at: number): string {
    return unescapeDouble(body, (message) => this.fail(message, at));
  }

  plainStart(text: string, at: number, afterKey: boolean): void {
    const reason = plainStartReason(text, afterKey);
    if (reason !== undefined) this.fail(reason, at);
  }

  printable(start: number, end: number): void {
    const bad = nonPrintable(this.src, start, end);
    if (bad >= 0) this.fail('the stream contains non-printable characters', bad);
  }

  printableQuoted(start: number, end: number): void {
    for (let i = start; i < end; i++) {
      const c = this.src.charCodeAt(i);
      if (c < SPACE && c !== TAB && c !== LF && c !== CR) {
        this.fail('expected valid JSON character', i);
      }
    }
  }

  skip(pos: number, limit: number): number {
    const s = this.src;
    let p = pos;
    while (p < limit) {
      const c = s[p];
      if (isSpaceOrBreak(c)) p++;
      else if (c === '#' && (p === this.start || RE_SPACE.test(s[p - 1] ?? ''))) {
        p = Math.min(lineEnd(s, p), limit);
      } else break;
    }
    return p;
  }

  entryStart(pos: number, separated: boolean): void {
    if (!separated) this.fail('missed comma between flow collection entries', pos);
    if (this.src[pos] === ',') this.fail("expected the node content, but found ','", pos);
  }

  flowEntry(
    isMap: boolean,
    out: ReturnType<typeof flowCollection>,
    pos: number,
    limit: number,
    depth: number,
    separated: boolean
  ): number {
    const s = this.src;
    out.key = undefined;
    this.entryStart(pos, separated);
    if (!isMap) {
      const [value, nextPos] = this.flow(pos, limit, ',]', depth + 1);
      out.list.push(value);
      if (out.items) out.items.push(this.take(nextPos));
      return nextPos;
    }
    const keyAt = pos;
    const [key, keyEnd] = this.flow(pos, limit, ':,}', depth + 1);
    const keyRange = this.node?.range;
    this.node = undefined;
    const name = keyString(key);
    if (keyRange) out.key = { key: name, keyRange };
    let nextPos = this.skip(keyEnd, limit);
    let value: YamlValue = null;
    if (s[nextPos] === ':') [value, nextPos] = this.flow(nextPos + 1, limit, ',}', depth + 1);
    if (this.assign(out.map, name, value, keyAt, keyEnd) && out.pairs && keyRange) {
      out.pairs.push({ key: name, keyRange, value: this.take(keyRange.end) });
    }
    return nextPos;
  }

  flowRecovering(open: number, limit: number, depth: number, anchor?: string): [YamlValue, number] {
    const s = this.src;
    const ch = s[open];
    const close = ch === '{' ? '}' : ']';
    const out = flowCollection(ch === '{', true);
    const value = ch === '{' ? out.map : out.list;
    const node = startFlow(this, out, open, value, anchor);
    const unclosed = () => {
      this.report(
        new YamlError(
          'YAML_SYNTAX',
          `this \`${ch}\` is never closed with \`${close}\``,
          open,
          open + 1
        )
      );
    };
    let pos = open + 1;
    let last = pos;
    let separated = true;
    for (;;) {
      pos = this.skip(pos, limit);
      if (pos >= limit) {
        unclosed();
        finishFlow(this, node, last);
        return [value, limit];
      }
      if (s[pos] === close) {
        finishFlow(this, node, pos + 1);
        return [value, pos + 1];
      }
      const entryAt = pos;
      try {
        pos = this.flowEntry(ch === '{', out, pos, limit, depth, separated);
        last = pos;
        pos = this.skip(pos, limit);
      } catch (err) {
        if (!(err instanceof YamlError)) throw err;
        this.report(err);
        this.node = undefined;
        const key = out.key;
        if (out.pairs && key && !UNSAFE_KEYS.has(key.key)) out.pairs.push(key);
        pos = flowResync(s, Math.max(entryAt, err.start), limit, this.start);
        last = Math.max(last, trimBack(s, pos, entryAt));
        if (pos < limit && s[pos] !== ',' && s[pos] !== close) {
          unclosed();
          finishFlow(this, node, last);
          return [value, pos];
        }
      }
      separated = s[pos] === ',';
      if (separated) pos++;
    }
  }

  private flowCollectionBody(
    open: number,
    limit: number,
    ch: string,
    depth: number,
    anchor?: string
  ): [YamlValue, number] {
    if (this.rootFlow) return this.flowRecovering(open, limit, depth, anchor);
    const s = this.src;
    const close = ch === '{' ? '}' : ']';
    const out = flowCollection(ch === '{', this.tree);
    const value = ch === '{' ? out.map : out.list;
    const node = startFlow(this, out, open, value, anchor);
    let pos = open + 1;
    let separated = true;
    for (;;) {
      pos = this.skip(pos, limit);
      if (pos >= limit) this.fail(`this \`${ch}\` is never closed with \`${close}\``, open);
      if (s[pos] === close) {
        finishFlow(this, node, pos + 1);
        return [value, pos + 1];
      }
      pos = this.flowEntry(ch === '{', out, pos, limit, depth, separated);
      pos = this.skip(pos, limit);
      separated = s[pos] === ',';
      if (separated) pos++;
    }
  }

  private flowDoubleQuoted(open: number, limit: number, anchor?: string): [YamlValue, number] {
    const s = this.src;
    let end = open + 1;
    while (end < limit && s[end] !== '"') end += s[end] === '\\' ? 2 : 1;
    if (end >= limit) this.fail('this double quoted value is never closed', open);
    this.printableQuoted(open + 1, end);
    const value = this.unquoteDouble(s.slice(open + 1, end), open);
    if (this.tree) this.leaf(value, open, end + 1, 'double');
    setAnchor(this, anchor, value);
    return [value, end + 1];
  }

  private flowSingleQuoted(open: number, limit: number, anchor?: string): [YamlValue, number] {
    const s = this.src;
    let end = open + 1;
    while (end < limit) {
      if (s[end] === "'") {
        if (s[end + 1] !== "'") break;
        end++;
      }
      end++;
    }
    if (end >= limit) this.fail('this single quoted value is never closed', open);
    this.printableQuoted(open + 1, end);
    const value = fold(s.slice(open + 1, end)).replace(/''/g, "'");
    if (this.tree) this.leaf(value, open, end + 1, 'single');
    setAnchor(this, anchor, value);
    return [value, end + 1];
  }

  private flowPlain(
    pos: number,
    limit: number,
    stops: string,
    anchor?: string
  ): [YamlValue, number] {
    const s = this.src;
    const err = flowPlainStartError(s, pos, limit, stops);
    if (err !== undefined) this.fail(err, pos);
    let end = pos;
    while (end < limit) {
      if (isFlowPlainStop(s, end, limit, stops)) break;
      if (s[end] === '#' && end > pos && RE_SPACE.test(s[end - 1] ?? '')) {
        return this.finishFlowPlain(pos, end, Math.min(lineEnd(s, end), limit), anchor);
      }
      end++;
    }
    return this.finishFlowPlain(pos, end, end, anchor);
  }

  private finishFlowPlain(
    pos: number,
    end: number,
    next: number,
    anchor?: string
  ): [YamlValue, number] {
    this.printable(pos, end);
    const value = this.scalar(fold(this.src.slice(pos, end).trim()), pos);
    if (this.tree) this.plainLeaf(value, pos, end);
    setAnchor(this, anchor, value);
    return [value, next];
  }

  flow(
    pos: number,
    limit: number,
    stops: string,
    depth: number,
    anchor?: string
  ): [YamlValue, number] {
    const s = this.src;
    let cur = this.skip(pos, limit);
    let curAnchor = anchor;
    while (this.anchors && cur < limit && s[cur] === '&') {
      if (curAnchor !== undefined) this.fail(DUP_ANCHOR, cur);
      let end: number;
      [curAnchor, end] = readRef(this, cur, limit, 'anchor');
      cur = this.skip(end, limit);
    }
    const ch = s[cur];
    if (this.anchors && cur < limit && ch === '*') return resolveAlias(this, cur, limit, curAnchor);
    if (cur < limit && (ch === '{' || ch === '[')) {
      this.depth(depth + 1, cur);
      return this.flowCollectionBody(cur, limit, ch, depth, curAnchor);
    }
    if (ch === '"') return this.flowDoubleQuoted(cur, limit, curAnchor);
    if (ch === "'") return this.flowSingleQuoted(cur, limit, curAnchor);
    return this.flowPlain(cur, limit, stops, curAnchor);
  }

  plainLeaf(value: YamlValue, start: number, end: number): void {
    let stop = end;
    while (stop > start && isSpaceOrBreak(this.src[stop - 1])) stop--;
    this.leaf(value, start, stop, 'plain');
  }

  blockScalar(header: string, parentIndent: number): string {
    const [text, nextLine] = readBlockScalar(
      this.lines,
      this.at,
      this.i,
      header,
      parentIndent,
      (s, e) => this.printable(s, e)
    );
    this.i = nextLine;
    return text;
  }

  anchorsMapping(text: string, indent: number): boolean {
    if (!RE_ANCHOR_ONLY.test(text)) return false;
    let j = this.i;
    while (this.lines[j]?.trim() === '') j++;
    const line = this.lines[j] ?? '';
    return leading(line) > indent && splitKey(line.trim()) !== null;
  }

  private readPlainContLine(
    line: string,
    tabs: boolean,
    commented: boolean
  ): { more: string; hasComment: boolean; from: number } {
    const from = this.lineRange(this.i)[0];
    if (!tabs && line.startsWith('\t')) {
      this.fail('tab characters must not be used in indentation', from - 1);
    }
    if (commented) this.fail('bad indentation of a mapping entry', from);
    const lineBody = stripComment(line);
    const more = lineBody.trim();
    const colon = mappingIndicator(more, false);
    if (colon >= 0) {
      this.fail(
        'bad indentation of a mapping entry',
        splitKey(more) !== null ? from : from + colon
      );
    }
    this.printable(from, from + more.length);
    return { more, hasComment: lineBody.length < line.length, from };
  }

  private inlinePlain(
    rest: string,
    at: number,
    indent: number,
    afterKey: boolean,
    anchor?: string
  ): YamlValue {
    const body = stripComment(rest);
    let text = body.trim();
    let textEnd = at + text.length;
    this.printable(at, textEnd);
    if (!this.anchors && this.anchorsMapping(text, indent)) this.fail(NO_ANCHORS, at);
    this.plainStart(text, at, afterKey);
    const indicator = mappingIndicator(text, true);
    if (indicator >= 0) this.fail('bad indentation of a mapping entry', at + indicator);
    let commented = body.length < rest.length;
    let broken = false;
    const tabs = indent < 0 && !(this.lines[this.i - 1] ?? '').startsWith(' ');
    while (this.i < this.lines.length) {
      const line = this.lines[this.i] ?? '';
      if (line.trim() === '') {
        let j = this.i;
        while (this.lines[j]?.trim() === '') j++;
        if (j >= this.lines.length || leading(this.lines[j] ?? '') <= indent) break;
        text += '\n'.repeat(j - this.i);
        broken = true;
        this.i = j;
        continue;
      }
      if (leading(line) <= indent) break;
      if (line.trimStart().startsWith('#')) {
        commented = true;
        this.i++;
        continue;
      }
      const next = this.readPlainContLine(line, tabs, commented);
      if (next.hasComment) commented = true;
      text += (broken ? '' : ' ') + next.more;
      broken = false;
      textEnd = next.from + next.more.length;
      this.i++;
    }
    let cut = text.length;
    while (cut > 0 && text.charCodeAt(cut - 1) === LF) cut--;
    const value = this.scalar(text.slice(0, cut), at);
    if (this.tree) this.leaf(value, at, textEnd, 'plain');
    setAnchor(this, anchor, value);
    return value;
  }

  inlineValue(
    rest: string,
    at: number,
    indent: number,
    depth: number,
    afterKey = false,
    anchor?: string
  ): YamlValue {
    let curRest = rest;
    let curAt = at;
    let curAnchor = anchor;
    while (this.anchors && curRest.startsWith('&')) {
      if (curAnchor !== undefined) this.fail(DUP_ANCHOR, curAt);
      let nextRest: string;
      [curAnchor, nextRest, curAt] = entryAnchor(this, curRest, curAt, this.i - 1);
      curRest = nextRest.trim();
    }
    const first = curRest[0];
    if ((first === '|' || first === '>') && RE_BLOCK_HEADER.test(curRest)) {
      const header = this.i - 1;
      const value = this.blockScalar(curRest, indent);
      if (this.tree) {
        let last = this.i - 1;
        while (last > header && (this.lines[last] ?? '').trim() === '') last--;
        const end =
          last > header
            ? (this.at[last] ?? 0) + (this.lines[last] ?? '').trimEnd().length
            : curAt + stripComment(curRest).trimEnd().length;
        this.leaf(value, curAt, end, first === '|' ? 'literal' : 'folded');
      }
      setAnchor(this, curAnchor, value);
      return value;
    }
    if (
      first === '{' ||
      first === '[' ||
      first === '"' ||
      first === "'" ||
      (this.anchors && first === '*')
    ) {
      const [value, end] = this.flow(curAt, this.end, '', depth, curAnchor);
      const line = this.lineOf(end, this.i - 1);
      const tailEnd = Math.min(lineEnd(this.src, end), this.end);
      const tail = stripComment(this.src.slice(end, tailEnd));
      if (tail.trim() !== '') {
        const from = end + leading(tail);
        this.fail('unexpected content after a value', from, end + tail.trimEnd().length);
      }
      this.i = line + 1;
      return value;
    }
    return this.inlinePlain(curRest, curAt, indent, afterKey, curAnchor);
  }

  private blockSeq(indent: number, depth: number, lineAt: number, anchor?: string): YamlValue[] {
    const out: YamlValue[] = [];
    const items: YamlNode[] | undefined = this.tree ? [] : undefined;
    let seqEnd = lineAt + 1;
    const seqNode: YamlSeqNode | undefined = items
      ? { kind: 'seq', flow: false, items, range: { start: lineAt, end: seqEnd } }
      : undefined;
    setAnchor(this, anchor, out, seqNode);
    while (this.i < this.lines.length) {
      this.skipBlank();
      if (this.i >= this.lines.length) break;
      const itemLine = this.i;
      try {
        if (this.indent() !== indent) break;
        const cur = (this.lines[this.i] ?? '').slice(indent);
        if (!isSeqItem(cur)) break;
        const rest = cur.slice(1);
        const pad = leading(rest) + 1;
        const restAt = (this.at[this.i] ?? 0) + indent + pad;
        const [itemAnchor, itemRest, itemAt] = entryAnchor(this, rest.trimStart(), restAt, this.i);
        const body = stripComment(itemRest).trim();
        if (body === '') {
          this.i++;
          out.push(this.block(indent + 1, depth + 1, itemAnchor));
        } else if (itemAnchor === undefined && (splitKey(body) !== null || isSeqItem(body))) {
          this.lines[this.i] = ' '.repeat(indent + pad) + itemRest.trimStart();
          out.push(this.block(indent + pad, depth + 1));
        } else {
          this.i++;
          out.push(this.inlineValue(itemRest.trim(), itemAt, indent, depth + 1, false, itemAnchor));
        }
        if (items) {
          const node = this.take(itemAnchor !== undefined ? itemAt : restAt - pad + 1);
          items.push(node);
          seqEnd = Math.max(seqEnd, restAt - pad + 1, node.range.end);
        }
      } catch (err) {
        if (!this.tree || !(err instanceof YamlError)) throw err;
        const bad = this.report(err);
        this.resync(Math.max(this.i, bad + 1, itemLine + 1), indent);
      }
    }
    finishFlow(this, seqNode, seqEnd);
    return out;
  }

  private blockMap(indent: number, depth: number, lineAt: number, anchor?: string): YamlMap {
    const out: YamlMap = {};
    const pairs: YamlPair[] | undefined = this.tree ? [] : undefined;
    let mapEnd = lineAt;
    const mapNode: YamlMapNode | undefined = pairs
      ? { kind: 'map', flow: false, pairs, range: { start: lineAt, end: mapEnd } }
      : undefined;
    setAnchor(this, anchor, out, mapNode);
    while (this.i < this.lines.length) {
      this.skipBlank();
      if (this.i >= this.lines.length) break;
      const entryLine = this.i;
      let keyAt = -1;
      let keyEnd = -1;
      let key: string | undefined;
      try {
        const k = this.indent();
        if (k < indent) break;
        if (k > indent) this.fail('bad indentation of a mapping entry', ...this.lineRange(this.i));
        const cur = (this.lines[this.i] ?? '').slice(indent);
        const km = splitKey(cur);
        if (!km) this.fail('can not read a block mapping entry', ...this.lineRange(this.i));
        keyAt = (this.at[this.i] ?? 0) + indent;
        keyEnd = keyAt + km.key.length;
        key = keyString(this.flow(keyAt, keyEnd, '', depth)[0]);
        const rest = cur.slice(km.length);
        const restAt = keyAt + km.length;
        this.i++;
        this.node = undefined;
        const [valAnchor, valRest, valAt] = entryAnchor(this, rest, restAt, entryLine);
        const value = this.mapEntryValue(valRest, valAt, indent, depth, valAnchor);
        const node = pairs ? this.take(restAt) : undefined;
        if (this.assign(out, key, value, keyAt, keyEnd) && pairs && node) {
          pairs.push({ key, keyRange: { start: keyAt, end: keyEnd }, value: node });
        }
        if (node) mapEnd = Math.max(mapEnd, keyEnd + 1, node.range.end);
      } catch (err) {
        if (!pairs || !(err instanceof YamlError)) throw err;
        const bad = this.report(err);
        if (key !== undefined && !UNSAFE_KEYS.has(key)) {
          pairs.push({ key, keyRange: { start: keyAt, end: keyEnd } });
        }
        mapEnd = Math.max(mapEnd, this.lineRange(entryLine)[1]);
        this.resync(Math.max(this.i, bad + 1, entryLine + 1), indent);
      }
    }
    finishFlow(this, mapNode, mapEnd);
    return out;
  }

  private mapEntryValue(
    valRest: string,
    valAt: number,
    indent: number,
    depth: number,
    valAnchor?: string
  ): YamlValue {
    if (stripComment(valRest).trim() !== '') {
      return this.inlineValue(valRest.trim(), valAt, indent, depth + 1, true, valAnchor);
    }
    this.skipBlank();
    const next = this.i < this.lines.length ? this.indent() : -1;
    const seq = next >= 0 && isSeqItem((this.lines[this.i] ?? '').slice(next));
    if (next > indent || (seq && next === indent)) {
      return this.block(seq ? indent : indent + 1, depth + 1, valAnchor);
    }
    return emptyAnchor(this, valAnchor, valAt);
  }

  block(minIndent: number, depth: number, anchor?: string): YamlValue {
    this.node = undefined;
    this.skipBlank();
    if (this.i >= this.lines.length) return emptyAnchor(this, anchor, this.end);
    const indent = this.indent(depth === 0);
    if (indent < minIndent) return emptyAnchor(this, anchor, this.at[this.i] ?? this.end);
    const lineAt = (this.at[this.i] ?? 0) + indent;
    this.depth(depth + 1, lineAt);
    const raw = this.lines[this.i] ?? '';
    const line = raw.slice(indent);

    if (isSeqItem(line)) return this.blockSeq(indent, depth, lineAt, anchor);
    if (splitKey(line) === null) {
      this.i++;
      if (this.anchors && line.startsWith('&')) {
        if (anchor !== undefined) this.fail(DUP_ANCHOR, lineAt);
        const [name, nextRest] = entryAnchor(this, line, lineAt, this.i - 1);
        if (stripComment(nextRest).trim() === '') return this.block(indent, depth, name);
      }
      const min = Math.max(minIndent, raw.slice(0, indent).indexOf('\t'));
      return this.inlineValue(line.trim(), lineAt, min - 1, depth, false, anchor);
    }
    return this.blockMap(indent, depth, lineAt, anchor);
  }

  read(): YamlValue {
    const from = this.skip(this.start, this.end);
    let flowFrom = from;
    if (this.anchors && this.src[from] === '&') {
      flowFrom = this.skip(refNameEnd(this.src, from, this.end), this.end);
    }
    const ch = this.src[flowFrom];
    if (flowFrom < this.end && (ch === '{' || ch === '[')) {
      const errors = this.diagnostics.list.length;
      this.rootFlow = this.tree;
      const [value, end] = this.flow(from, this.end, '', 0);
      this.rootFlow = false;
      const rest = this.skip(end, this.end);
      if (rest >= this.end) return value;
      if (this.tree && this.diagnostics.list.length > errors) {
        const [, to] = this.lineRange(this.lineOf(rest, 0));
        this.report(new YamlError('YAML_SYNTAX', END_EXPECTED, rest, to));
        return value;
      }
    }
    if (this.tree) {
      this.anchors?.clear();
      return this.readTree();
    }
    const value = this.block(0, 0);
    this.skipBlank();
    if (this.i < this.lines.length && (this.lines[this.i] ?? '').trim() !== '...') {
      this.fail(END_EXPECTED, ...this.lineRange(this.i));
    }
    return value;
  }

  readTree(): YamlValue {
    let first: [YamlValue, YamlNode | undefined] | undefined;
    let map: YamlMap | undefined;
    let root: YamlMapNode | undefined;
    const dup = (k: string, s: number, e: number) =>
      this.report(new YamlError('YAML_SYNTAX', `duplicated mapping key \`${k}\``, s, e));
    for (;;) {
      this.skipBlank();
      if (this.i >= this.lines.length || (this.lines[this.i] ?? '').trim() === '...') break;
      const from = this.i;
      if (first) {
        const [at, to] = this.lineRange(from);
        this.report(new YamlError('YAML_SYNTAX', END_EXPECTED, at, Math.max(to, at)));
      }
      let value: YamlValue;
      try {
        value = this.block(0, 0);
      } catch (err) {
        if (!(err instanceof YamlError)) throw err;
        this.i = Math.max(this.i, this.report(err) + 1, from + 1);
        continue;
      }
      if (this.i === from) this.i++;
      const node = this.node;
      first ??= [value, node];
      if (node?.kind !== 'map') continue;
      const entries = value as YamlMap;
      if (root && map) for (const pair of node.pairs) mergeRootPair(map, root, pair, entries, dup);
      else [root, map] = [node, entries];
    }
    this.node = root ?? first?.[1];
    return map ?? first?.[0] ?? null;
  }
}

/**
 * Read the YAML in `src` (or in `[options.start, options.end)` of it) with YAML 1.2 JSON schema
 * semantics. Never throws: errors come back as diagnostics with ranges into `src`.
 */
export function parseYamlDocument(src: string, options: YamlTreeOptions): YamlTreeResult;
export function parseYamlDocument(src: string, options?: YamlOptions): YamlResult;
export function parseYamlDocument(
  src: string,
  options: YamlOptions & { tree?: boolean; anchors?: boolean } = {}
): YamlResult | YamlTreeResult {
  const start = options.start ?? 0;
  const end = options.end ?? src.length;
  const diagnostics = new Diagnostics();
  const tree = options.tree === true;
  let mode = tree ? 1 : 0;
  if (tree && options.anchors === true) mode = 2;
  const reader = new Reader(src, start, end, options.indent ?? '', diagnostics, mode);
  try {
    for (let i = start; i < end; i++) {
      if (src.charCodeAt(i) !== NUL) continue;
      const message = 'null byte is not allowed in input';
      if (tree) reader.report(new YamlError('YAML_SYNTAX', message, i, i + 1));
      else reader.fail(message, i);
    }
    const value = reader.read();
    if (!tree) return { value, diagnostics: diagnostics.list };
    const list = [...diagnostics.list].sort((a, b) => a.range.start - b.range.start);
    return { value, root: reader.node ?? null, diagnostics: list };
  } catch (err) {
    if (!(err instanceof YamlError)) throw err;
    diagnostics.error(err.code, `Invalid YAML: ${err.message}.`, {
      start: err.start,
      end: err.end,
    });
    if (!tree) return { value: null, diagnostics: diagnostics.list };
    return { value: null, root: null, diagnostics: diagnostics.list };
  }
}

/** A YAML mapping (not null, an array, or a scalar). */
export function isYamlMap(value: YamlValue | undefined): value is YamlMap {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
