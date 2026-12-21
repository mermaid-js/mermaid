// D597: this file stays whole as a port of the reference implementation; its `complexity` entries
// in eslint-suppressions.json are deliberate.
/**
 * A small YAML reader covering what Mermaid feeds to js-yaml with the JSON schema: block and
 * flow collections, quoted and plain scalars, and block scalars. Used for front matter and for
 * flowchart shape data (`@{ … }`).
 *
 * Changes from the reference implementation:
 * - it reads a range of the original source in place, so every diagnostic has a real range;
 * - errors are diagnostics, not exceptions; the first error stops the read (as in js-yaml);
 * - `__proto__`, `constructor` and `prototype` keys are dropped with a warning;
 * - duplicate keys, tags, anchors, aliases and reserved indicators are errors, as in js-yaml;
 * - nesting is capped at {@link MAX_YAML_DEPTH} levels across block and flow collections.
 *
 * Editors opt in to a tree mode (`{ tree: true }`, R-LANG-5): it also returns a {@link YamlNode}
 * tree with a range for every key and value, and keeps reading after an error: per entry in
 * block collections and in a root flow document (#169); a flow collection inside a block value
 * still fails as a whole, as the block entry's error, so the read stays linear.
 *
 * Every step is linear in the text it reads (R-PARSE-7).
 */
import { LF, NUL } from '../parser-kit/char-codes.ts';
import { Diagnostics } from '../parser-kit/diagnostics.ts';
import { UNSAFE_KEYS, YamlError, isYamlMap } from './yaml-nodes.ts';
import { plainNumber, unescapeDouble } from './yaml-scalar.ts';
import type {
  YamlMap,
  YamlMapNode,
  YamlNode,
  YamlOptions,
  YamlPair,
  YamlResult,
  YamlScalarNode,
  YamlScalarStyle,
  YamlTreeOptions,
  YamlTreeResult,
  YamlValue,
} from './yaml-nodes.ts';
import { lineEnd, newlineAt } from '../parser-kit/scanner.ts';
import {
  isSeqItem,
  splitKey,
  fold,
  stripComment,
  mappingIndicator,
  nonPrintable,
  leading,
  quotedEnd,
  flowResync,
  trimBack,
  trimBlanks,
  lineIndex,
  flowPlainStartError,
  flowPlainEnd,
  foldBlockLines,
  plainStartError,
  nonPrintableQuoted,
  skipFlowSpace,
} from './yaml-text.ts';

export { isYamlMap };
export type { YamlMap, YamlOptions, YamlResult, YamlTreeOptions, YamlTreeResult, YamlValue };

/** Maximum nesting of collections. Deeper input is an error instead of a stack overflow. */
export const MAX_YAML_DEPTH = 64;

const RE_BLOCK_HEADER = /^[|>][-+0-9]*[ \t]*(?:#.*)?$/s;
const RE_INDENT_DIGIT = /[1-9]/;
const END_EXPECTED = 'end of the stream or a document separator is expected';
const BAD_INDENT = 'bad indentation of a mapping entry';
// An anchor alone on its line: `&a`, with nothing after it but a comment.
const RE_ANCHOR_ONLY = /^&[^ \t\n\r]+$/;
const NO_ANCHORS = 'tags, anchors and aliases (`!`, `&`, `*`) are not supported';

/** One read of one YAML range. Lines keep their offsets into the original source. */
export class YamlReader {
  /** Line text, with the fence indent removed. */
  readonly lines: string[] = [];
  /** Offset of `lines[i][0]` in the source. */
  readonly at: number[] = [];
  /** Offset where the raw line `i` starts (before the indent is removed). */
  readonly raw: number[] = [];
  i = 0;
  /** Tree mode: the node of the value read last, taken by the collection that holds it. */
  node: YamlNode | undefined;
  /** Tree mode: lines that already have an error (one error per line). */
  readonly errorLines = new Set<number>();
  /** Tree mode: reading a root flow document, which an unclosed collection runs to the end of. */
  rootFlow = false;
  #pendingKey: YamlPair | undefined;

  constructor(
    readonly src: string,
    readonly start: number,
    readonly end: number,
    indent: string,
    readonly diagnostics: Diagnostics,
    readonly tree = false
  ) {
    let pos = start;
    for (;;) {
      let e = lineEnd(src, pos);
      if (e > end) e = end;
      const cut =
        indent && pos + indent.length <= e && src.startsWith(indent, pos) ? indent.length : 0;
      this.lines.push(src.slice(pos + cut, e));
      this.at.push(pos + cut);
      this.raw.push(pos);
      if (e >= end) break;
      pos = e + (newlineAt(src, e) || 1);
    }
  }

  /** Tree mode: record a scalar node for the value just read. */
  leaf(value: YamlValue, start: number, end: number, style: YamlScalarStyle): void {
    this.node = {
      kind: 'scalar',
      value: value as YamlScalarNode['value'],
      style,
      range: { start, end },
    };
  }

  /** Tree mode: the node of the value just read (an empty `null` at `at` if there is none). */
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

  #err(fatal: boolean, msg: string, start: number, end = start + 1): void {
    if (fatal) this.fail(msg, start, end);
    this.report(new YamlError('YAML_SYNTAX', msg, start, Math.max(end, start)));
  }

  #line(i = this.i): string {
    return this.lines[i] ?? '';
  }
  #at(i = this.i): number {
    return this.at[i] ?? 0;
  }

  #nextText(j = this.i): number {
    while (j < this.lines.length && trimBlanks(this.#line(j)) === '') j++;
    return j;
  }

  #catchBlock(err: unknown, line: number, indent?: number): void {
    if ((indent !== undefined && !this.tree) || !(err instanceof YamlError)) throw err;
    const next = Math.max(this.i, this.report(err) + 1, line + 1);
    if (indent === undefined) this.i = next;
    else this.resync(next, indent);
  }
  lineRange(i: number): [number, number] {
    const text = this.#line(i);
    const at = this.at[i] ?? this.end;
    return [at + leading(text), at + text.length];
  }

  skipBlank(): void {
    while (this.i < this.lines.length) {
      const line = this.#line();
      const t = trimBlanks(line);
      // `---` is a document marker only at the start of a line, with at most blanks after it;
      // indented, it is text.
      if (t && !t.startsWith('#') && (t !== '---' || !line.startsWith('-'))) break;
      this.i++;
    }
  }

  /**
   * The indent of line `i`. A tab in it is an error, but for the `root` line of a document that
   * is one scalar: js-yaml reads no block collection or block scalar after a tab, and still
   * reads the scalar (#1604). The indent is then all the blanks before it.
   */
  indent(root = false): number {
    const line = this.#line();
    let k = 0;
    while (line[k] === ' ') k++;
    if (line[k] === '\t') {
      const lead = leading(line);
      const text = line.slice(lead);
      if (root && !isSeqItem(text) && splitKey(text) === null && !RE_BLOCK_HEADER.test(text))
        return lead;
      this.fail('tabs are not allowed for indentation', this.#at() + k);
    }
    return k;
  }

  /** Tree mode: report `err` unless its line already has an error. Returns its line. */
  report(err: YamlError): number {
    // Not `lineOf`, which a subclass may override. Errors can come in any order.
    const lo = lineIndex(this.raw, err.start, 0);
    if (!this.errorLines.has(lo)) {
      this.errorLines.add(lo);
      this.diagnostics.error(err.code, `Invalid YAML: ${err.message}.`, {
        start: err.start,
        end: err.end,
      });
    }
    return lo;
  }

  /**
   * Tree mode: after an error in an entry of a collection at `indent`, go on at the first line
   * from `from` that can start the next entry: skip the rest of the entry (lines indented
   * deeper), blank and comment lines, and lines that only close a flow collection.
   */
  resync(from: number, indent: number): void {
    this.i = from;
    while (this.i < this.lines.length) {
      const line = this.#line();
      const lead = leading(line);
      const c = line[lead];
      if (c && c !== '#' && c !== '}' && c !== ']' && lead <= indent) break;
      this.i++;
    }
  }

  /** Index of the line that contains `offset`. */
  lineOf(offset: number, from: number): number {
    return lineIndex(this.raw, offset, from);
  }

  /**
   * Store `value` under `key`, refusing duplicate keys and dropping prototype keys. Returns
   * whether it was stored.
   */
  assign(target: YamlMap, key: string, value: YamlValue, start: number, end: number): boolean {
    if (UNSAFE_KEYS.has(key)) {
      this.diagnostics.warning(
        'YAML_UNSAFE_KEY',
        `The key \`${key}\` is not allowed and was ignored.`,
        { start, end }
      );
      return false;
    }
    if (Object.hasOwn(target, key)) return this.onDup(key, start, end, true);
    target[key] = value;
    return true;
  }

  protected onDup(key: string, start: number, end: number, fatal: boolean): boolean {
    this.#err(fatal, `duplicated mapping key \`${key}\``, start, end);
    return false;
  }

  protected onTag(at: number): never {
    this.fail(NO_ANCHORS, at);
  }

  protected keyName(key: YamlValue): string {
    return String(key);
  }

  protected flowAt(from: number): number {
    return from;
  }

  protected bind<T extends YamlNode>(_value: YamlValue, node: T): T {
    return node;
  }

  depth(depth: number, at: number): void {
    if (depth > MAX_YAML_DEPTH)
      this.fail(`nesting is deeper than ${MAX_YAML_DEPTH} levels`, at, at + 1, 'YAML_TOO_DEEP');
  }

  /** A plain scalar starting at `at`. */
  scalar(raw: string, at: number): YamlValue {
    const s = trimBlanks(raw);
    if (s === '' || s === '~' || s === 'null' || s === 'Null' || s === 'NULL') return null;
    if (s === 'true' || s === 'True' || s === 'TRUE') return true;
    if (s === 'false' || s === 'False' || s === 'FALSE') return false;
    const c = s[0] ?? '';
    if (c === '!' || c === '&' || c === '*') this.onTag(at);
    if (c === '@' || c === '`')
      this.fail(`\`${c}\` is reserved and cannot start a plain value`, at);
    if (c !== '-' && c !== '+' && c !== '.' && (c < '0' || c > '9')) return s;
    return plainNumber(s) ?? s;
  }

  unquoteDouble(body: string, at: number): string {
    return unescapeDouble(body, (message) => this.fail(message, at));
  }

  plainStart(text: string, at: number, afterKey: boolean): void {
    const msg = plainStartError(text, afterKey, BAD_INDENT);
    if (msg !== undefined) this.fail(msg, at);
  }

  /** js-yaml: plain and block scalar text must be printable (comments are not checked). */
  printable(start: number, end: number): void {
    const bad = nonPrintable(this.src, start, end);
    if (bad >= 0) this.fail('the stream contains non-printable characters', bad);
  }

  /** js-yaml: quoted text may hold any character but C0 controls other than tab. */
  printableQuoted(start: number, end: number): void {
    const bad = nonPrintableQuoted(this.src, start, end);
    if (bad >= 0) this.fail('expected valid JSON character', bad);
  }

  skip(pos: number, limit: number): number {
    return skipFlowSpace(this.src, pos, limit, this.start);
  }

  // Entries of a flow collection are separated by exactly one comma, as js-yaml requires.
  entryStart(pos: number, separated: boolean): void {
    if (!separated) this.fail('missed comma between flow collection entries', pos);
    if (this.src[pos] === ',') this.fail("expected the node content, but found ','", pos);
  }

  /**
   * One entry of a flow collection at `pos` (a `key: value` pair of a mapping, or an item),
   * stored in `out`; `separated` when a `,` (or the opening bracket) comes before it. Returns
   * the offset after it. `out.key` holds the key once it is read.
   */
  #flowEntry(
    target: YamlMap | YamlValue[],
    nodes: YamlPair[] | YamlNode[] | undefined,
    pos: number,
    limit: number,
    depth: number,
    separated: boolean
  ): number {
    const s = this.src;
    this.#pendingKey = undefined;
    this.entryStart(pos, separated);
    if (Array.isArray(target)) {
      let value: YamlValue;
      [value, pos] = this.flow(pos, limit, ',]', depth + 1);
      target.push(value);
      if (nodes) (nodes as YamlNode[]).push(this.take(pos));
      return pos;
    }
    const keyAt = pos;
    let key: YamlValue;
    [key, pos] = this.flow(pos, limit, ':,}', depth + 1);
    const keyEnd = pos;
    const keyRange = this.node?.range;
    this.node = undefined;
    const name = this.keyName(key);
    if (keyRange) this.#pendingKey = { key: name, keyRange };
    pos = this.skip(pos, limit);
    let value: YamlValue = null;
    if (s[pos] === ':') [value, pos] = this.flow(pos + 1, limit, ',}', depth + 1);
    if (this.assign(target, name, value, keyAt, keyEnd) && nodes && keyRange) {
      (nodes as YamlPair[]).push({ key: name, keyRange, value: this.take(keyRange.end) });
    }
    return pos;
  }

  /** Tree mode: open a collection node at `start` before its entries are read. */
  #openCol(
    value: YamlMap | YamlValue[],
    nodes: YamlPair[] | YamlNode[] | undefined,
    start: number,
    flow: boolean
  ): YamlNode | undefined {
    if (!nodes) return undefined;
    const range = { start, end: start };
    return (this.node = this.bind(
      value,
      Array.isArray(value)
        ? { kind: 'seq', flow, items: nodes as YamlNode[], range }
        : { kind: 'map', flow, pairs: nodes as YamlPair[], range }
    ));
  }

  #endNode(node: YamlNode | undefined, end: number): void {
    if (!node) return;
    node.range.end = end;
    this.node = node;
  }

  #flowRecover(
    err: unknown,
    pairs: YamlPair[] | undefined,
    entryAt: number,
    limit: number
  ): number {
    if (!this.rootFlow || !(err instanceof YamlError)) throw err;
    this.report(err);
    this.node = undefined;
    const key = this.#pendingKey;
    if (pairs && key && !UNSAFE_KEYS.has(key.key)) pairs.push(key);
    return flowResync(this.src, Math.max(entryAt, err.start), limit, this.start);
  }

  #flowUnclosed(open: number, end: number, node: YamlNode | undefined): void {
    const ch = this.src[open];
    this.#err(
      !this.rootFlow,
      `this \`${ch}\` is never closed with \`${ch === '{' ? '}' : ']'}\``,
      open
    );
    this.#endNode(node, end);
  }

  #flowCollection(open: number, limit: number, depth: number): [YamlValue, number] {
    const value: YamlMap | YamlValue[] = this.src[open] === '{' ? {} : [];
    const nodes = this.rootFlow || this.tree ? [] : undefined;
    return this.flowLoop(open, limit, depth, value, nodes, this.#openCol(value, nodes, open, true));
  }

  private flowLoop(
    open: number,
    limit: number,
    depth: number,
    value: YamlMap | YamlValue[],
    nodes: YamlPair[] | YamlNode[] | undefined,
    node: YamlNode | undefined
  ): [YamlValue, number] {
    const s = this.src;
    const close = Array.isArray(value) ? ']' : '}';
    let pos = open + 1;
    let last = pos;
    let separated = true;
    for (;;) {
      pos = this.skip(pos, limit);
      if (pos >= limit) {
        this.#flowUnclosed(open, last, node);
        return [value, limit];
      }
      if (s[pos] === close) {
        this.#endNode(node, pos + 1);
        return [value, pos + 1];
      }
      const entryAt = pos;
      try {
        pos = this.#flowEntry(value, nodes, pos, limit, depth, separated);
        last = pos;
        pos = this.skip(pos, limit);
      } catch (err) {
        const recovered = this.flowLoopCatch(err, value, nodes, [open, entryAt, last, limit], node);
        if (recovered < 0) return [value, -recovered - 1];
        pos = recovered;
        last = Math.max(last, trimBack(s, pos, entryAt));
      }
      separated = s[pos] === ',';
      if (separated) pos++;
    }
  }

  private flowLoopCatch(
    err: unknown,
    value: YamlMap | YamlValue[],
    nodes: YamlPair[] | YamlNode[] | undefined,
    bounds: readonly [open: number, entryAt: number, last: number, limit: number],
    node: YamlNode | undefined
  ): number {
    const [open, entryAt, last, limit] = bounds;
    const isSeq = Array.isArray(value);
    const close = isSeq ? ']' : '}';
    const pos = this.#flowRecover(
      err,
      isSeq ? undefined : (nodes as YamlPair[] | undefined),
      entryAt,
      limit
    );
    if (pos < limit && this.src[pos] !== ',' && this.src[pos] !== close) {
      this.#flowUnclosed(open, Math.max(last, trimBack(this.src, pos, entryAt)), node);
      return -(pos + 1);
    }
    return pos;
  }

  private flowQuoted(pos: number, limit: number): [YamlValue, number] {
    const s = this.src;
    const next = quotedEnd(s, pos, limit);
    const dbl = s[pos] === '"';
    const kind = dbl ? 'double' : 'single';
    if (next < 0) this.fail(`this ${kind} quoted value is never closed`, pos);
    const raw = s.slice(pos + 1, next - 1);
    this.printableQuoted(pos + 1, next - 1);
    const value = dbl ? this.unquoteDouble(raw, pos) : fold(raw).replace(/''/g, "'");
    if (this.tree) this.leaf(value, pos, next, kind);
    return [value, next];
  }

  private flowPlain(pos: number, limit: number, stops: string): [YamlValue, number] {
    const s = this.src;
    if (stops !== '') {
      const msg = flowPlainStartError(s, pos, limit);
      if (msg !== undefined) this.fail(msg, pos);
    }
    const [end, nextEnd] = flowPlainEnd(s, pos, limit, stops);
    this.printable(pos, end);
    const value = this.scalar(fold(trimBlanks(s.slice(pos, end))), pos);
    if (this.tree) this.plainLeaf(value, pos, end);
    return [value, nextEnd < 0 ? end : nextEnd];
  }

  // Parses a flow value starting at `pos`, up to `limit`; returns the value and the offset after it.
  flow(pos: number, limit: number, stops: string, depth: number): [YamlValue, number] {
    pos = this.skip(pos, limit);
    const ch = this.src[pos];
    if (pos < limit && (ch === '{' || ch === '[')) {
      this.depth(depth + 1, pos);
      const saved = this.#pendingKey;
      try {
        return this.#flowCollection(pos, limit, depth);
      } finally {
        this.#pendingKey = saved;
      }
    }
    if (ch === '"' || ch === "'") return this.flowQuoted(pos, limit);
    return this.flowPlain(pos, limit, stops);
  }

  /** Tree mode: a plain flow scalar in `[start, end)`, without the blanks around it. */
  plainLeaf(value: YamlValue, start: number, end: number): void {
    this.leaf(value, start, trimBack(this.src, end, start), 'plain');
  }

  blockScalar(header: string, parentIndent: number): string {
    const folded = header.startsWith('>');
    const strip = header.includes('-');
    const keep = !strip && header.includes('+');
    const explicit = RE_INDENT_DIGIT.exec(header);
    let indent = explicit ? parentIndent + Number(explicit[0]) : -1;
    const out: string[] = [];
    while (this.i < this.lines.length) {
      const line = this.#line();
      if (trimBlanks(line) === '') {
        out.push('');
        this.i++;
        continue;
      }
      const k = leading(line);
      if (indent === -1) {
        if (k <= parentIndent) break;
        indent = k;
      }
      if (k < indent) break;
      const lineAt = this.#at();
      this.printable(lineAt, lineAt + line.length);
      out.push(line.slice(indent));
      this.i++;
    }
    return foldBlockLines(out, folded, strip, keep);
  }

  /**
   * Whether `text`, the plain value on line `this.i - 1`, is an anchor over a nested block
   * mapping (`k: &a` above `  x: 1`). `scalar` would reject the anchor, but the mapping's first
   * line is read as the value's continuation and fails first, on its indentation (#774).
   */
  anchorsMapping(text: string, indent: number): boolean {
    if (!RE_ANCHOR_ONLY.test(text)) return false;
    const line = this.#line(this.#nextText());
    return leading(line) > indent && splitKey(trimBlanks(line)) !== null;
  }

  private inlineBlockScalar(rest: string, at: number, indent: number): YamlValue {
    const header = this.i - 1;
    const value = this.blockScalar(rest, indent);
    if (this.tree) {
      // The range runs to the end of the last line with text (or of the header).
      let last = this.i - 1;
      while (last > header && trimBlanks(this.#line(last)) === '') last--;
      const lastText = last > header ? this.#line(last) : stripComment(rest);
      const end = (last > header ? this.#at(last) : at) + trimBack(lastText);
      this.leaf(value, at, end, rest.startsWith('|') ? 'literal' : 'folded');
    }
    return value;
  }

  private inlineContLine(
    line: string,
    tabs: boolean,
    commented: boolean
  ): [more: string, end: number, commented: boolean] {
    const from = this.lineRange(this.i)[0];
    if (!tabs && line.startsWith('\t'))
      this.fail('tab characters must not be used in indentation', from - 1);
    if (commented) this.fail(BAD_INDENT, from);
    const lineBody = stripComment(line);
    const more = trimBlanks(lineBody);
    const colon = mappingIndicator(more, false);
    if (colon >= 0) {
      // A `key:` line is reported from its start, other text at the `:`.
      const where = splitKey(more) !== null ? from : from + colon;
      this.fail(BAD_INDENT, where);
    }
    this.printable(from, from + more.length);
    return [more, from + more.length, lineBody.length < line.length];
  }

  private inlineBlankGap(indent: number): string | null {
    const j = this.#nextText();
    if (j >= this.lines.length || leading(this.#line(j)) <= indent) return null;
    const gap = '\n'.repeat(j - this.i);
    this.i = j;
    return gap;
  }

  private inlineContinuation(
    text: string,
    textEnd: number,
    indent: number,
    commented: boolean,
    tabs: boolean
  ): [string, number] {
    // Whether `text` ends in a kept line break; asking `text.endsWith` would flatten the
    // growing string on every line and make a long value quadratic (R-PARSE-7).
    let broken = false;
    while (this.i < this.lines.length) {
      const line = this.#line();
      if (trimBlanks(line) === '') {
        const gap = this.inlineBlankGap(indent);
        if (gap === null) break;
        text += gap;
        broken = true;
        continue;
      }
      if (leading(line) <= indent) break;
      if (line[leading(line)] === '#') {
        commented = true;
        this.i++;
        continue;
      }
      const [more, end, lineCommented] = this.inlineContLine(line, tabs, commented);
      commented = commented || lineCommented;
      text += (broken ? '' : ' ') + more;
      broken = false;
      textEnd = end;
      this.i++;
    }
    // Blank lines kept for a continuation that never came are not part of the value.
    let cut = text.length;
    while (cut > 0 && text.charCodeAt(cut - 1) === LF) cut--;
    return [text.slice(0, cut), textEnd];
  }

  /** The value starting at offset `at` (`afterKey`: it follows `key:`); line `this.i - 1` holds it. */
  inlineValue(
    rest: string,
    at: number,
    indent: number,
    depth: number,
    afterKey = false
  ): YamlValue {
    const first = rest[0];
    if ((first === '|' || first === '>') && RE_BLOCK_HEADER.test(rest)) {
      return this.inlineBlockScalar(rest, at, indent);
    }
    if (first === '{' || first === '[' || first === '"' || first === "'") {
      // The value may continue on later lines: read it straight from the source.
      const [value, end] = this.flow(at, this.end, '', depth);
      return this.endFlow(value, end);
    }
    const body = stripComment(rest);
    const initial = trimBlanks(body);
    this.printable(at, at + initial.length);
    if (this.anchorsMapping(initial, indent)) this.fail(NO_ANCHORS, at);
    this.plainStart(initial, at, afterKey);
    const indicator = mappingIndicator(initial, true);
    // `k: a: b` or `k: a:` at a line end: js-yaml reads a second mapping entry and fails.
    if (indicator >= 0) this.fail(BAD_INDENT, at + indicator);
    // js-yaml: a root scalar that starts in column 0 or after a tab continues on a line that
    // starts with a tab; below a key or an item, or a space-indented root, it does not.
    const tabs = indent < 0 && !this.#line(this.i - 1).startsWith(' ');
    const [text, textEnd] = this.inlineContinuation(
      initial,
      at + initial.length,
      indent,
      body.length < rest.length,
      tabs
    );
    const value = this.scalar(text, at);
    if (this.tree) this.leaf(value, at, textEnd, 'plain');
    return value;
  }

  protected endFlow(value: YamlValue, end: number): YamlValue {
    const line = this.lineOf(end, this.i - 1);
    const tailEnd = Math.min(lineEnd(this.src, end), this.end);
    const tail = stripComment(this.src.slice(end, tailEnd));
    if (trimBlanks(tail) !== '') {
      const from = end + leading(tail);
      this.fail('unexpected content after a value', from, end + trimBack(tail));
    }
    this.i = line + 1;
    return value;
  }

  private blockSeqItem(
    cur: string,
    indent: number,
    depth: number,
    out: YamlValue[],
    items: YamlNode[] | undefined
  ): number {
    const rest = cur.slice(1);
    const pad = leading(rest) + 1;
    const restAt = this.#at() + indent + pad;
    const body = trimBlanks(stripComment(rest));
    if (body === '') {
      this.i++;
      out.push(this.block(indent + 1, depth + 1));
    } else if (splitKey(body) !== null || isSeqItem(body)) {
      // `- key: value` and `- - x` open a collection at the column after `- `
      // (the rewritten line keeps its length, so offsets stay valid).
      this.lines[this.i] = ' '.repeat(indent + pad) + rest.slice(pad - 1);
      out.push(this.block(indent + pad, depth + 1));
    } else {
      this.i++;
      out.push(this.inlineValue(trimBlanks(rest), restAt, indent, depth + 1));
    }
    if (!items) return -1;
    const node = this.take(restAt - pad + 1);
    items.push(node);
    return Math.max(restAt - pad + 1, node.range.end);
  }

  private blockSeq(indent: number, lineAt: number, depth: number): YamlValue[] {
    const out: YamlValue[] = [];
    const items: YamlNode[] | undefined = this.tree ? [] : undefined;
    let seqEnd = lineAt + 1;
    const seqNode = this.#openCol(out, items, lineAt, false);
    while (this.i < this.lines.length) {
      this.skipBlank();
      if (this.i >= this.lines.length) break;
      const itemLine = this.i;
      try {
        if (this.indent() !== indent) break;
        const cur = this.#line().slice(indent);
        if (!isSeqItem(cur)) break;
        const end = this.blockSeqItem(cur, indent, depth, out, items);
        if (end > seqEnd) seqEnd = end;
      } catch (err) {
        this.#catchBlock(err, itemLine, indent);
      }
    }
    this.#endNode(seqNode, seqEnd);
    return out;
  }

  private blockMapValue(rest: string, restAt: number, indent: number, depth: number): YamlValue {
    if (trimBlanks(stripComment(rest)) !== '') {
      return this.inlineValue(trimBlanks(rest), restAt, indent, depth + 1, true);
    }
    this.skipBlank();
    if (this.i >= this.lines.length) return null;
    const next = this.indent();
    const seq = isSeqItem(this.#line().slice(next));
    if (next > indent || (seq && next === indent)) {
      return this.block(seq ? indent : indent + 1, depth + 1);
    }
    return null;
  }

  private blockMapEntry(
    indent: number,
    depth: number,
    out: YamlMap,
    pairs: YamlPair[] | undefined,
    slot: { keyAt: number; keyEnd: number; key: string | undefined }
  ): number {
    const k = this.indent();
    if (k < indent) return -2;
    if (k > indent) this.fail(BAD_INDENT, ...this.lineRange(this.i));
    const cur = this.#line().slice(indent);
    const km = splitKey(cur);
    if (!km) this.fail('can not read a block mapping entry', ...this.lineRange(this.i));
    slot.keyAt = this.#at() + indent;
    slot.keyEnd = slot.keyAt + km.key.length;
    slot.key = this.keyName(this.flow(slot.keyAt, slot.keyEnd, '', depth)[0]);
    const restAt = slot.keyAt + km.length;
    this.i++;
    this.node = undefined;
    const value = this.blockMapValue(cur.slice(km.length), restAt, indent, depth);
    const node = pairs ? this.take(restAt) : undefined;
    if (this.assign(out, slot.key, value, slot.keyAt, slot.keyEnd) && pairs && node) {
      pairs.push({ key: slot.key, keyRange: { start: slot.keyAt, end: slot.keyEnd }, value: node });
    }
    // A dropped key still counts towards the span of the mapping.
    return node ? Math.max(slot.keyEnd + 1, node.range.end) : -1;
  }

  private blockMap(indent: number, lineAt: number, depth: number): YamlMap {
    const out: YamlMap = {};
    const pairs: YamlPair[] | undefined = this.tree ? [] : undefined;
    let mapEnd = lineAt;
    const mapNode = this.#openCol(out, pairs, lineAt, false);
    while (this.i < this.lines.length) {
      this.skipBlank();
      if (this.i >= this.lines.length) break;
      const entryLine = this.i;
      const slot = { keyAt: -1, keyEnd: -1, key: undefined as string | undefined };
      try {
        const end = this.blockMapEntry(indent, depth, out, pairs, slot);
        if (end === -2) break;
        if (end > mapEnd) mapEnd = end;
      } catch (err) {
        this.#catchBlock(err, entryLine, indent);
        // The key stays (without a value) when it was read and is not a prototype key.
        if (slot.key !== undefined && !UNSAFE_KEYS.has(slot.key)) {
          pairs!.push({ key: slot.key, keyRange: { start: slot.keyAt, end: slot.keyEnd } });
        }
        mapEnd = Math.max(mapEnd, this.lineRange(entryLine)[1]);
      }
    }
    this.#endNode(mapNode, mapEnd);
    return out;
  }

  block(minIndent: number, depth: number): YamlValue {
    this.node = undefined;
    this.skipBlank();
    if (this.i >= this.lines.length) return null;
    const indent = this.indent(depth === 0);
    if (indent < minIndent) return null;
    const lineAt = this.#at() + indent;
    this.depth(depth + 1, lineAt);
    const raw = this.#line();
    const line = raw.slice(indent);

    if (isSeqItem(line)) return this.blockSeq(indent, lineAt, depth);

    if (splitKey(line) === null) {
      this.i++;
      // A plain scalar continues on any line indented more than its parent node. After a tab
      // in the indent, js-yaml takes the spaces before the tab as the indent: a later line
      // continues the value only when it has at least as many.
      const min = Math.max(minIndent, raw.slice(0, indent).indexOf('\t'));
      return this.inlineValue(trimBlanks(line), lineAt, min - 1, depth);
    }

    return this.blockMap(indent, lineAt, depth);
  }

  read(): YamlValue {
    let from = this.skip(this.start, this.end);
    // A document-start marker is not the document: what follows it says whether this is a
    // root flow document (D894). `skipBlank` passes the marker for a block document.
    const l = this.lineOf(from, 0);
    if (from === this.at[l] && trimBlanks(this.#line(l)) === '---')
      from = this.skip(from + 3, this.end);
    const flowAt = this.flowAt(from);
    const ch = this.src[flowAt];
    if (flowAt < this.end && (ch === '{' || ch === '[')) {
      const errors = this.diagnostics.list.length;
      this.rootFlow = this.tree;
      const [value, end] = this.flow(from, this.end, '', 0);
      this.rootFlow = false;
      const rest = this.skip(end, this.end);
      if (rest >= this.end) return value;
      // Tree mode: a root flow document read with errors stays the root; the text after it is
      // one more error (else it is read again as a block, as the default mode does).
      if (this.tree && this.diagnostics.list.length > errors) {
        const [, to] = this.lineRange(this.lineOf(rest, 0));
        this.#err(false, END_EXPECTED, rest, to);
        return value;
      }
    }
    if (this.tree) return this.readTree();
    const value = this.block(0, 0);
    this.skipBlank();
    if (this.i < this.lines.length && trimBlanks(this.#line()) !== '...') {
      this.fail(END_EXPECTED, ...this.lineRange(this.i));
    }
    return value;
  }

  /**
   * Tree mode: the root block, and after it ends early (a less indented line, or a mapping
   * after a sequence), each further block from the line where the last one stopped, with one
   * error for that line. The root is the first block that is a mapping (else the first block);
   * later mappings add their entries to it, and other later blocks are read only for their
   * errors.
   */
  readTree(): YamlValue {
    let first: [YamlValue, YamlNode | undefined] | undefined;
    let map: YamlMap | undefined;
    let root: YamlMapNode | undefined;
    for (;;) {
      this.skipBlank();
      if (this.i >= this.lines.length || trimBlanks(this.#line()) === '...') break;
      const from = this.i;
      if (first) this.#err(false, END_EXPECTED, ...this.lineRange(from));
      let value: YamlValue;
      try {
        value = this.block(0, 0);
      } catch (err) {
        this.#catchBlock(err, from);
        continue;
      }
      if (this.i === from) this.i++;
      const node = this.node;
      first ??= [value, node];
      if (node?.kind !== 'map') continue;
      // A block mapping node always comes with its YamlMap value.
      const entries = value as YamlMap;
      if (root && map) for (const pair of node.pairs) this.#merge(map, root, pair, entries);
      else [root, map] = [node, entries];
    }
    this.node = root ?? first?.[1];
    return map ?? first?.[0] ?? null;
  }

  /** Tree mode: add `pair` of a later root mapping (values in `from`) to the root. */
  #merge(map: YamlMap, root: YamlMapNode, pair: YamlPair, from: YamlMap): void {
    root.range.end = Math.max(root.range.end, pair.value?.range.end ?? pair.keyRange.end);
    if (Object.hasOwn(map, pair.key)) {
      const { start, end } = pair.keyRange;
      root.pairs.push(
        this.onDup(pair.key, start, end, false) ? pair : { key: pair.key, keyRange: pair.keyRange }
      );
      return;
    }
    if (pair.value && Object.hasOwn(from, pair.key)) map[pair.key] = from[pair.key] ?? null;
    root.pairs.push(pair);
  }

  /** Run the read, converting thrown parse errors into diagnostics. */
  run(): YamlResult | YamlTreeResult {
    try {
      for (let i = this.start; i < this.end; i++) {
        if (this.src.charCodeAt(i) === NUL)
          this.#err(!this.tree, 'null byte is not allowed in input', i);
      }
      const value = this.read();
      if (!this.tree) return { value, diagnostics: this.diagnostics.list };
      // Errors of a flow collection can be reported after later ones (its own `never closed`).
      const list = [...this.diagnostics.list].sort((a, b) => a.range.start - b.range.start);
      return { value, root: this.node ?? null, diagnostics: list };
    } catch (err) {
      if (!(err instanceof YamlError)) throw err;
      this.diagnostics.error(err.code, `Invalid YAML: ${err.message}.`, {
        start: err.start,
        end: err.end,
      });
      const diagnostics = this.diagnostics.list;
      return this.tree ? { value: null, root: null, diagnostics } : { value: null, diagnostics };
    }
  }
}

/**
 * Read the YAML in `src` (or in `[options.start, options.end)` of it) with js-yaml's JSON
 * schema semantics. Never throws: errors come back as diagnostics with ranges into `src`.
 *
 * With `tree: true` (for editors) the result also has the node tree, with a range for every
 * key and value, and the read goes on after an error, with at most one error per line.
 */
export function parseYaml(src: string, options: YamlTreeOptions): YamlTreeResult;
export function parseYaml(src: string, options?: YamlOptions): YamlResult;
export function parseYaml(
  src: string,
  options: YamlOptions & { tree?: boolean } = {}
): YamlResult | YamlTreeResult {
  return new YamlReader(
    src,
    options.start ?? 0,
    options.end ?? src.length,
    options.indent ?? '',
    new Diagnostics(),
    options.tree === true
  ).run();
}
