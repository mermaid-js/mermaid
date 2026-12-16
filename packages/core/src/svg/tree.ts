/**
 * The compact tree backing (ADR-3): flat parallel arrays (tag, attribute slice, parent,
 * first child, next sibling), wrapped by the `SvgTree` view that `postRender` hooks edit.
 * Used only when a `postRender` hook is registered; otherwise the writer streams.
 */
import { BLANK_REL, TEXT_HOLDERS } from './allowlist.ts';
import { checkTag, formatValue } from './encode.ts';
import { esc, escAttr } from './escape.ts';
import type { AllowedAttr, AllowedTag, Attrs, AttrTypes, Brand } from './types.ts';

/** A handle to one node of an `SvgTree`. */
export type SvgNode = Brand<number, 'SvgNode'>;

/** What `SvgTree.find` looks for: every given field must match. */
export type SvgMatch =
  | { readonly tag?: AllowedTag; readonly class?: string; readonly 'data-id'?: string }
  | ((node: SvgNode, tree: SvgTree) => boolean);

/** The view `postRender` hooks get. It accepts only allowed tags, attributes and branded values. */
export interface SvgTree {
  /** The document node. Its children are the top-level elements; it has no tag. */
  readonly root: SvgNode;
  /** Elements matching `match`, in document order. */
  find(match: SvgMatch): SvgNode[];
  /** The element's tag, or undefined for the document node and text nodes. */
  tag(node: SvgNode): AllowedTag | undefined;
  /** A text node's content (unescaped), or undefined for elements. */
  textOf(node: SvgNode): string | undefined;
  /** An attribute as written (unescaped), or undefined when absent. */
  getAttr(node: SvgNode, name: AllowedAttr): string | undefined;
  /** Sets an attribute; `undefined` removes it. */
  setAttr<K extends AllowedAttr>(node: SvgNode, name: K, value: AttrTypes[K] | undefined): void;
  /** Appends an element as the last child of `parent` and returns it. */
  append(parent: SvgNode, tag: AllowedTag, attrs?: Attrs): SvgNode;
  /** Appends a text node as the last child of `parent` (which must be able to hold text). */
  appendText(parent: SvgNode, text: string): void;
  /** Detaches a node and its subtree. */
  remove(node: SvgNode): void;
  children(node: SvgNode): SvgNode[];
  parent(node: SvgNode): SvgNode | undefined;
  /** Serialises the tree. */
  serialize(): string;
}

const NONE = -1;
const TEXT = '#text';
const DOC = '#document';
/** Checked markup kept as written: an embedded diagram's root (ADR-15). */
const RAW = '#raw';

type Node = [
  tag: string,
  text: string,
  parent: number,
  children: number[],
  attrs: Map<string, string> | undefined,
];

export class CompactTree implements SvgTree {
  readonly root = 0 as SvgNode;
  readonly #nodes: Node[] = [[DOC, '', NONE, [], undefined]];

  #node(n: number): number {
    if (!Number.isInteger(n) || n < 0 || n >= this.#nodes.length)
      throw new RangeError(`No such SVG node: ${n}`);
    return n;
  }

  #link(parent: number, tag: string, text: string, attrs?: Map<string, string>): number {
    const n = this.#nodes.length;
    this.#nodes.push([tag, text, parent, [], attrs]);
    this.#nodes[parent]![3].push(n);
    return n;
  }

  /** Appends without the view's checks on `parent`; used by the writer. */
  appendElement(parent: number, tag: string, attrs: Attrs | undefined): number {
    checkTag(tag);
    let map: Map<string, string> | undefined;
    if (attrs) {
      let blank = false;
      for (const name in attrs) {
        const value = formatValue(tag, name, (attrs as Record<string, unknown>)[name]);
        if (value === undefined) continue;
        if (name === 'target' && value === '_blank') blank = true;
        (map ??= new Map()).set(name, value);
      }
      // `_blank` always gets rel="noopener noreferrer": replaced in place, or added last.
      if (blank && tag === 'a') (map ??= new Map()).set('rel', BLANK_REL);
    }
    return this.#link(parent, tag, '', map);
  }

  /** The tag of node `n` as stored, for the writer's checks. */
  tagOf(n: number): string | undefined {
    return this.#nodes[n]?.[0];
  }

  /** Appends a `<style>` holding a theme style sheet; used by the writer only. */
  appendStyleSheet(parent: number, css: string): void {
    this.#link(this.#link(parent, 'style', ''), TEXT, css);
  }

  /** Appends an embedded diagram's checked root `<svg>`, written as is; used by the writer only. */
  appendRaw(parent: number, markup: string): void {
    this.#link(parent, RAW, markup);
  }

  /** Appends a text node unless the text escapes to nothing. */
  appendTextNode(parent: number, text: string): void {
    const tag = this.#nodes[parent]![0];
    if (!TEXT_HOLDERS.has(tag)) throw new TypeError(`<${tag}> cannot hold text`);
    if (esc(text) === '') return;
    this.#link(parent, TEXT, text);
  }

  #isElement(n: number): boolean {
    const tag = this.#nodes[n]![0];
    return tag !== TEXT && tag !== DOC && tag !== RAW;
  }

  find(match: SvgMatch): SvgNode[] {
    const out: SvgNode[] = [];
    const test =
      typeof match === 'function'
        ? (n: number) => match(n as SvgNode, this)
        : (n: number) =>
            (match.tag === undefined || this.#nodes[n]![0] === match.tag) &&
            (match['data-id'] === undefined ||
              this.getAttr(n as SvgNode, 'data-id') === match['data-id']) &&
            (match.class === undefined ||
              (this.getAttr(n as SvgNode, 'class') ?? '').split(/\s+/).includes(match.class));
    const stack = [...this.#nodes[0]![3]].reverse();
    while (stack.length > 0) {
      const c = stack.pop()!;
      if (this.#isElement(c) && test(c)) out.push(c as SvgNode);
      const kids = this.#nodes[c]![3];
      for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]!);
    }
    return out;
  }

  tag(node: SvgNode): AllowedTag | undefined {
    const n = this.#node(node);
    return this.#isElement(n) ? (this.#nodes[n]![0] as AllowedTag) : undefined;
  }

  textOf(node: SvgNode): string | undefined {
    const entry = this.#nodes[this.#node(node)]!;
    return entry[0] === TEXT ? entry[1] : undefined;
  }

  getAttr(node: SvgNode, name: AllowedAttr): string | undefined {
    return this.#nodes[this.#node(node)]![4]?.get(name);
  }

  setAttr<K extends AllowedAttr>(node: SvgNode, name: K, value: AttrTypes[K] | undefined): void {
    const n = this.#node(node);
    if (!this.#isElement(n)) throw new TypeError('Only elements have attributes');
    const entry = this.#nodes[n]!;
    const tag = entry[0];
    let text = formatValue(tag, name, value);
    if (name === 'rel' && text !== undefined && entry[4]?.get('target') === '_blank')
      text = BLANK_REL;
    if (text === undefined) entry[4]?.delete(name);
    else (entry[4] ??= new Map()).set(name, text);
    if (tag === 'a' && name === 'target' && text === '_blank')
      (entry[4] ??= new Map()).set('rel', BLANK_REL);
  }

  append(parent: SvgNode, tag: AllowedTag, attrs?: Attrs): SvgNode {
    const p = this.#node(parent);
    const pt = this.#nodes[p]![0];
    if (pt === TEXT || pt === RAW) throw new TypeError('Text nodes have no children');
    return this.appendElement(p, tag, attrs) as SvgNode;
  }

  appendText(parent: SvgNode, text: string): void {
    this.appendTextNode(this.#node(parent), text);
  }

  remove(node: SvgNode): void {
    const n = this.#node(node);
    if (n === 0) throw new TypeError('The document node cannot be removed');
    const entry = this.#nodes[n]!;
    const p = entry[2];
    if (p === NONE) return;
    const kids = this.#nodes[p]![3];
    const at = kids.indexOf(n);
    if (at >= 0) kids.splice(at, 1);
    entry[2] = NONE;
  }

  children(node: SvgNode): SvgNode[] {
    return [...this.#nodes[this.#node(node)]![3]] as SvgNode[];
  }

  parent(node: SvgNode): SvgNode | undefined {
    const p = this.#nodes[this.#node(node)]![2];
    return p === NONE ? undefined : (p as SvgNode);
  }

  serialize(): string {
    let out = '';
    const stack: number[] = [];
    const push = (kids: readonly number[]) => {
      for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]!);
    };
    push(this.#nodes[0]![3]);
    while (stack.length > 0) {
      const c = stack.pop()!;
      if (c < 0) {
        out += '</' + this.#nodes[~c]![0] + '>';
        continue;
      }
      const [tag, text, , kids, attrs] = this.#nodes[c]!;
      if (tag === TEXT || tag === RAW) {
        out += tag === RAW ? text : esc(text);
        continue;
      }
      out += '<' + tag;
      if (attrs) for (const [k, v] of attrs) out += ' ' + k + '="' + escAttr(v) + '"';
      if (kids.length === 0) out += '/>';
      else {
        out += '>';
        stack.push(~c);
        push(kids);
      }
    }
    return out;
  }
}
