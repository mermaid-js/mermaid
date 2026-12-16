/**
 * The flow family parser's grammar rules: vertices, links, chains, the one-line statements,
 * the header and the document loop. A diagram's parser extends {@link FlowParser} with its
 * block rules (flowchart's `subgraph`; agentflow's `flow`, `global` and `connector`), how it
 * reads `@{ … }`, and its `parse()`.
 *
 * The descent follows the reference implementation's port of v12's `flow.jison`
 * (`src/diagrams/flowchart/parser.ts` at 3a2f075). Changes from the reference implementation are
 * listed in `flow-parser-base.ts`.
 */
import { inKindSet, Kind, nodeId } from '@mermaid-js/core/parser-kit';
import { STOP } from './support.ts';
import type {
  AstCallback,
  AstId,
  AstNode,
  Diagnostic,
  ParseResult,
  Range,
} from '@mermaid-js/core/parser-kit';
import type {
  FlowChainStmt,
  FlowEdge,
  FlowHeader,
  FlowLabelNode,
  FlowNodeStmt,
  FlowSimpleKind,
  FlowSimpleStmt,
  FlowStatement,
} from './flow-ast.ts';
import { FlowParserBase } from './flow-parser-base.ts';
import type {
  FlowDocItem,
  FlowLinkInfo,
  FlowParseOptionsBase,
  FlowParserBuilder,
  FlowShapeData,
  FlowVertexParts,
} from './flow-parser-base.ts';
import { FLOW_DIRECTIONS, NO_ITEMS } from './flow-tables.ts';

/**
 * The first node statement of `list` with a name: a scan for short lists, a map for the long
 * ones of `A & B & …` fan-out (each edge looks up both its ends).
 */
function byName(list: readonly FlowNodeStmt[]): (name: string) => FlowNodeStmt | undefined {
  if (list.length < 8) return (name) => list.find((n) => n.name === name);
  const map = new Map<string, FlowNodeStmt>();
  for (const n of list) if (!map.has(n.name)) map.set(n.name, n);
  return (name) => map.get(name);
}

/** A vertex's bracketed shape and label. */
type FlowShapeParts = FlowVertexParts & { label?: FlowLabelNode };

function namesOf(item: FlowNodeStmt | FlowNodeStmt[], out: string[] = []): string[] {
  if (Array.isArray(item)) for (const n of item) out.push(n.name);
  else out.push(item.name);
  return out;
}

function collectChain(
  first: FlowNodeStmt | FlowNodeStmt[],
  later: (FlowNodeStmt | FlowNodeStmt[])[] | undefined
): string[] {
  const out: string[] = [];
  if (later) for (let k = later.length - 1; k >= 0; k--) namesOf(later[k]!, out);
  return namesOf(first, out);
}

/** What the family's `parse()` tail needs of a model. */
export interface FlowModelLike {
  readonly callbacks: readonly { readonly range?: Range }[];
  readonly warnings: Diagnostic[];
}

/** The rules every dialect has. */
export abstract class FlowParser<
  B extends FlowParserBuilder,
  O extends FlowParseOptionsBase,
  X extends AstNode<string>,
  F,
> extends FlowParserBase<B, O, X, F> {
  // ---- what a dialect writes ----------------------------------------------------------

  /**
   * The dialect's own block or line at the cursor, whose first token has the kind `t`: whether
   * it read one. A block header pushes a frame; a line that is no statement is skipped.
   */
  protected abstract block(t: number): boolean;

  /** `end` at the cursor: close the innermost block, or report that none is open. */
  protected abstract closeEnd(): void;

  /** The text ended: close the blocks still open, each with its diagnostic. */
  protected abstract closeOpenBlocks(): void;

  /**
   * A statement of the dialect's own that starts with the kind `t` (the cursor is on it): what
   * v12's grammar adds to an enclosing block's list for it, or `undefined` when `t` starts
   * none.
   */
  protected ownStatement(_t: number, _out: FlowStatement<X>[]): FlowDocItem | undefined {
    return undefined;
  }

  /** Whether a mention of the unknown `name` makes a vertex: not a blank one. */
  protected creates(name: string): boolean {
    return name.trim() !== '';
  }

  /**
   * What a mention `node` hands the builder: `parts`, to which a dialect may add where they
   * were written (`shapeFrom` is the first token of the shape, when the mention may have one).
   */
  protected mentionParts(
    _node: FlowNodeStmt,
    parts: FlowVertexParts,
    _shapeFrom?: number
  ): FlowVertexParts {
    return parts;
  }

  /** The word at the source offset `at`, after the header keyword, is no direction. */
  protected notDirection(_at: number): void {
    // Nothing more to say than `UNKNOWN_DIRECTION`.
  }

  // ---- vertices and chains ------------------------------------------------------------

  /**
   * Vertices a `style` line made, by name, with that line's AST id, until a node mention names
   * them. One that no mention names takes the line's id, so its `data-ast` is in the AST (#987).
   */
  readonly #styledOnly = new Map<string, AstId>();
  readonly #ownParts = this.mentionParts !== FlowParser.prototype.mentionParts;
  #chainCount = 0;

  /** A vertex's AST id is its first mention's: `n:<name>`. */
  protected nodeAst(name: string): AstId {
    return this.db.vertices.get(name)?.ast ?? nodeId(name);
  }

  /** The AST id of a node mention of `name` (`n:<name>`, `n:<name>@2`, …). */
  protected nodeMention(name: string, base?: AstId): AstId {
    if (this.#styledOnly.size > 0) this.#styledOnly.delete(name);
    return this.ids.node(name, base);
  }

  /** A mention that may create the vertex: its definition when it does. */
  protected nodeSymbol(name: string, r: Range, known = this.db.vertices.has(name)): void {
    // An edge id (`e1@{ … }`) names the edge: v12 never makes it a vertex (`namesEdge`).
    if (!known && this.db.hasEdge(name)) return this.edgeSymbol(name, r);
    const creates = !known && this.creates(name);
    this.st.symbol(name, 'node', r, creates ? 'def' : 'ref');
  }

  /**
   * A mention of the edge id `name` at `r`. A generated id (`L_B_D_0`) is made of its ends'
   * names, so each end also gets a node mention inside it: renaming the node then renames the
   * id with it, and the written id keeps naming the same edge (#170).
   */
  private edgeSymbol(name: string, r: Range): void {
    this.st.symbol(name, 'edge', r, 'ref');
    const edge = this.db.edgeNamed(name);
    if (!edge || edge.isUserDefinedId || this.src.slice(r.start, r.end) !== name) return;
    const { start, end } = edge;
    if (!name.startsWith(`L_${start}_${end}_`)) return;
    const from = r.start + 2;
    const to = from + start.length + 1;
    this.st.symbol(start, 'node', { start: from, end: from + start.length }, 'ref');
    this.st.symbol(end, 'node', { start: to, end: to + end.length }, 'ref');
  }

  private vertex(): FlowNodeStmt {
    const { db } = this;
    const startTok = this.i;
    const [name, nameRange] = this.idString();
    const existing = db.vertices.get(name);
    this.nodeSymbol(name, nameRange, existing !== undefined);
    const base = existing && !existing.ast.includes('@') ? existing.ast : undefined;
    const id = this.nodeMention(name, base);
    const node: FlowNodeStmt = {
      id,
      type: 'Node',
      range: nameRange,
      name,
      nameRange,
    };
    const shapeFrom = this.i;
    const parts = this.shape();
    if (!parts && existing !== undefined && !this.#ownParts) return node;
    db.addVertex(
      name,
      base ?? (id.includes('@') ? nodeId(name) : id),
      nameRange,
      this.#ownParts ? this.mentionParts(node, parts ?? {}, shapeFrom) : parts
    );
    if (parts) {
      if (parts.type !== undefined) node.shape = parts.type;
      if (parts.label) node.label = parts.label;
      node.range = this.span(startTok);
    }
    return node;
  }

  /** The bracketed shape and label after a node id, if any. */
  private shape(): FlowShapeParts | undefined {
    const { T, tb } = this;
    this.tested(tb.SHAPE_KINDS);
    const k = this.kind();
    const simple = tb.SHAPES[k];
    if (simple) {
      this.open('node label', simple[2]);
      const label = this.text();
      this.closer(simple[1]);
      return { label, type: simple[0] };
    }
    if (k === T.PS || k === T.DiamondStart) return this.nestedShape(k);
    if (k === T.VertexWithPropsStart) return this.propsShape();
    if (k === T.TrapStart || k === T.InvTrapStart) return this.trapShape(k);
    return undefined;
  }

  /** `(…)` and `{…}`, or doubled: `((…))` and `{{…}}`. The cursor is on the opener `k`. */
  private nestedShape(k: number): FlowShapeParts {
    const { T } = this;
    const round = k === T.PS;
    const close = round ? T.PE : T.DiamondStop;
    const closeText = round ? '`)`' : '`}`';
    this.open('node label', closeText);
    this.tested(k);
    const doubled = this.kind() === k;
    if (doubled) this.open('node label', closeText);
    const label = this.text();
    this.closer(close);
    if (doubled) this.closer(close);
    const pair: readonly [string, string] = round ? ['round', 'circle'] : ['diamond', 'hexagon'];
    return { label, type: pair[doubled ? 1 : 0] };
  }

  /** `[field:value|label]`; the cursor is on its opener. */
  private propsShape(): FlowShapeParts {
    const { T } = this;
    this.open('node label', '`]`');
    const field = this.raw(this.expect(T.NodeString));
    this.expect(T.Colon);
    const value = this.raw(this.expect(T.NodeString));
    this.expect(T.Pipe);
    const label = this.text();
    this.closer(T.SQE);
    const props = Object.fromEntries([[field, value]]) as Record<string, string>;
    return { label, type: 'rect', props };
  }

  /** `[/…\]`, `[\…/]`, `[/…/]` and `[\…\]`; the cursor is on the opener `k`. */
  private trapShape(k: number): FlowShapeParts {
    const { T } = this;
    const trap = k === T.TrapStart;
    this.open('node label', trap ? '`\\]` or `/]`' : '`/]` or `\\]`');
    const label = this.text();
    this.tested2(T.TrapEnd, T.InvTrapEnd);
    if (this.kind() !== (trap ? T.InvTrapEnd : T.TrapEnd)) {
      this.closer(trap ? T.TrapEnd : T.InvTrapEnd);
      return { label, type: trap ? 'trapezoid' : 'inv_trapezoid' };
    }
    this.i++;
    this.popOpen();
    return { label, type: trap ? 'lean_right' : 'lean_left' };
  }

  private styledVertex(): FlowNodeStmt {
    const node = this.vertex();
    this.tested(this.T.StyleSeparator);
    if (this.kind() === this.T.StyleSeparator) {
      this.i++;
      const [cls, r] = this.idString();
      this.st.symbol(cls, 'class', r, 'ref');
      this.db.setClass(node.name, cls);
      node.className = cls;
      node.range = { start: node.range.start, end: r.end };
    }
    return node;
  }

  private applyData(node: FlowNodeStmt, data: FlowShapeData): void {
    this.db.addVertex(
      node.name,
      this.nodeAst(node.name),
      data.range,
      this.mentionParts(node, { data: data.value })
    );
    node.dataRange = data.range;
    node.range = { start: node.range.start, end: data.range.end };
  }

  /**
   * `A`, `A@{…}`, `A & B & …`: one node or an array of nodes, each also pushed to `chain`. With
   * the dialect's `dataBlanks`, blanks (no line break) may come before `@{`: 12.4.0's flowchart
   * `node SPACE shapeData` (mermaid-js/mermaid#8591). The lexer makes one `Space` of a run of
   * blanks, as v12's `SPACE` was.
   */
  private node(chain: (FlowNodeStmt | FlowEdge)[]): FlowNodeStmt | FlowNodeStmt[] {
    const { T } = this;
    let last = this.styledVertex();
    chain.push(last);
    let nodes: FlowNodeStmt[] | undefined;
    for (;;) {
      this.tested(T.ShapeData);
      if (
        this.dialect.dataBlanks &&
        this.kind() === T.Space &&
        this.kind(this.i + 1) === T.ShapeData
      )
        this.i++;
      const data = this.kind() === T.ShapeData ? this.shapeData() : undefined;
      this.tested(T.Space);
      const next =
        this.kind() === T.Space && this.ampersand(!!data) ? this.styledVertex() : undefined;
      if (data) this.applyData(last, data);
      if (!next) return nodes ?? last;
      (nodes ??= [last]).push(next);
      chain.push(next);
      last = next;
    }
  }

  /**
   * The blanks at the cursor and a ` & ` after them: whether another node follows. `afterData`
   * is whether the node before had `@{ … }`, which only `&` may follow on its line unless the
   * dialect's `dataBlanks` is on.
   */
  private ampersand(afterData: boolean): boolean {
    const { T, tb } = this;
    do {
      this.i++;
      this.tested(T.Space);
    } while (this.kind() === T.Space);
    this.tested(T.Amp);
    if (this.kind() !== T.Amp) {
      // In 12.2.0's grammar blanks after `@{ … }` must lead to `&` (v12 drops them before a line
      // break); 12.3.0's flowchart lets them end the node (D621).
      if (afterData && !this.dialect.dataBlanks)
        this.fail(
          [T.Amp],
          `after ${tb.dataName} \`@{ … }\` only \`&\` and another node may follow on the line`
        );
      return false;
    }
    this.i++;
    this.tested(T.Space);
    if (this.kind() !== T.Space) this.fail([T.Space]);
    do this.i++;
    while (this.kind() === T.Space);
    return true;
  }

  private link(): [FlowLinkInfo, Range, FlowLabelNode | undefined] {
    const { T, tb } = this;
    const from = this.i;
    let id: string | undefined;
    this.tested(tb.LINK_KINDS);
    if (this.kind() === T.LinkId) {
      id = this.raw();
      const r = { start: this.start(this.i), end: this.end(this.i) - 1 };
      this.st.symbol(id.slice(0, -1), 'edge', r, 'def');
      this.i++;
    }
    this.tested2(T.Link, T.StartLink);
    const k = this.kind();
    if (k === T.Link) {
      const info = this.dialect.destructLink(this.raw(this.i++));
      if (id !== undefined) info.id = id;
      let label: FlowLabelNode | undefined;
      this.tested(T.Pipe);
      if (this.kind() === T.Pipe) {
        this.open('edge label', '`|`');
        label = this.text();
        info.text = { text: label.text, type: label.type };
        this.closer(T.Pipe);
        this.tested2(T.Space, T.NodeString);
        if (this.kind() === T.Space) this.i++;
      }
      return [info, this.span(from), label];
    }
    if (k === T.StartLink) {
      const startText = this.raw();
      this.open('edge label', 'arrow such as `-->`');
      const label = this.edgeText();
      const end = this.raw(this.expect(T.Link, T.EdgeText));
      this.popOpen();
      const info = this.dialect.destructLink(end, startText);
      info.text = { text: label.text, type: label.type };
      if (id !== undefined) info.id = id;
      return [info, this.span(from), label];
    }
    return this.fail([T.Link, T.StartLink]);
  }

  /**
   * Nodes joined by links, pushed to `chain` with an edge node per edge. Returns what v12
   * collected into an enclosing block.
   */
  private vertexStatement(collect: boolean, chain: (FlowNodeStmt | FlowEdge)[]): readonly string[] {
    const { db, ids, T, tb } = this;
    let stmt = this.node(chain);
    const first = collect ? stmt : undefined;
    // v12 collected `$3.concat($1)` per link, newest first: kept as parts, joined once.
    let later: (FlowNodeStmt | FlowNodeStmt[])[] | undefined;
    for (;;) {
      this.tested(tb.LINK_KINDS);
      const t = this.kind();
      if (t !== T.Link && t !== T.StartLink && t !== T.LinkId) {
        return collect ? collectChain(first!, later) : NO_ITEMS;
      }
      const [info, linkRange, label] = this.link();
      const next = this.node(chain);
      const before = db.edges.length;
      if (!Array.isArray(stmt) && !Array.isArray(next)) {
        db.addEdge(stmt.name, next.name, info, ids, linkRange);
      } else {
        db.addLink({
          starts: namesOf(stmt),
          ends: namesOf(next),
          info,
          ids,
          at: linkRange,
        });
      }
      this.edgeNodes(before, stmt, next, linkRange, label, chain);
      if (collect) (later ??= []).push(next);
      stmt = next;
    }
  }

  /** An edge node on `chain` for each edge the model has from index `before` on. */
  private edgeNodes(
    before: number,
    starts: FlowNodeStmt | readonly FlowNodeStmt[],
    ends: FlowNodeStmt | readonly FlowNodeStmt[],
    linkRange: Range,
    label: FlowLabelNode | undefined,
    chain: (FlowNodeStmt | FlowEdge)[]
  ): void {
    const { db } = this;
    const fromOf = Array.isArray(starts) ? byName(starts) : undefined;
    const toOf = Array.isArray(ends) ? byName(ends) : undefined;
    for (let k = before; k < db.edges.length; k++) {
      const edge = db.edges[k] as (typeof db.edges)[number];
      const from = fromOf ? fromOf(edge.start) : (starts as FlowNodeStmt);
      const to = toOf ? toOf(edge.end) : (ends as FlowNodeStmt);
      const ast: FlowEdge = {
        id: edge.ast,
        type: 'Edge',
        range: {
          start: from?.range.start ?? linkRange.start,
          end: to?.range.end ?? linkRange.end,
        },
        from: edge.start,
        to: edge.end,
        edgeId: edge.id,
        linkRange,
      };
      if (label) ast.label = label;
      chain.push(ast);
    }
  }

  // ---- other statements ---------------------------------------------------------------

  private style(): string {
    const { tb } = this;
    this.tested(tb.STYLE_WANT);
    if (!inKindSet(tb.STYLE_PART, this.kind())) this.fail([this.T.NodeString]);
    const from = this.i++;
    for (;;) {
      this.tested(tb.STYLE_WANT);
      if (!inKindSet(tb.STYLE_PART, this.kind())) break;
      this.i++;
    }
    return this.runText(from, this.i);
  }

  private stylesOpt(): string[] {
    const out = [this.style()];
    for (;;) {
      this.tested(this.T.Comma);
      if (this.kind() !== this.T.Comma) break;
      this.i++;
      out.push(this.style());
    }
    return out;
  }

  /**
   * Each id of a comma list written at `r`, with its own range when the list is written as is
   * (else `r`): passed to `mention` and pushed to `out`.
   */
  private refs(
    list: string,
    r: Range,
    out: string[],
    mention: (part: string, r: Range) => void
  ): void {
    let at = r.start;
    const exact = this.src.slice(r.start, r.end) === list;
    for (const part of list.split(',')) {
      mention(part, exact ? { start: at, end: at + part.length } : r);
      out.push(part);
      at += part.length + 1;
    }
  }

  private linkStyleStatement(): void {
    const { db, T } = this;
    const at = this.i;
    this.i++;
    this.expect(T.Space);
    const positions: string[] = [];
    this.tested2(T.Default, T.Num);
    if (this.kind() === T.Default) positions.push(this.raw(this.i++));
    else {
      positions.push(this.raw(this.expect(T.Num, T.Default)));
      while (this.kind() === T.Comma) {
        this.i++;
        positions.push(this.raw(this.expect(T.Num)));
      }
    }
    this.expect(T.Space);
    this.tested2(T.Interpolate, T.NodeString);
    if (this.kind() !== T.Interpolate) {
      const styles = this.stylesOpt();
      // An index error is semantic: the statement parses on (R-PARSE-4).
      db.updateLink(positions, styles, this.span(at));
      return;
    }
    this.i++;
    this.expect(T.Space);
    const [interpolate] = this.alphaNum();
    const styles = this.kind() === T.Space ? (this.i++, this.stylesOpt()) : undefined;
    if (db.updateLinkInterpolate(positions, interpolate, this.span(at)) && styles)
      db.updateLink(positions, styles, this.span(at));
  }

  /** A `"…"` value in a click statement (one Str token, as jison requires). */
  private expectStr(...also: number[]): string {
    const { T, tb } = this;
    if (this.probe !== undefined) this.tested([T.Str, ...also]);
    if (this.kind() !== T.Str) return this.fail([T.Str, ...also]);
    return this.labelRun(tb.NONE, [T.Str], 'string').text;
  }

  /** `click …` and `call …`; returns the callback, for the AST. */
  private clickStatement(out: string[]): AstCallback | undefined {
    const { db, T } = this;
    const at = this.i;
    const id = this.raw(this.i++);
    // The token's own range: `range` would widen it over `click`.
    this.refs(id, { start: this.start(at), end: this.end(at) }, out, (part, pr) =>
      this.st.symbol(part, 'node', pr, 'ref')
    );
    this.tested2(T.CallbackName, T.Href);
    this.tested2(T.Str, T.NodeString);
    const k = this.kind();
    if (k === T.CallbackName) {
      const name = this.raw(this.i++);
      this.tested(T.CallbackArgs);
      const args = this.kind() === T.CallbackArgs ? this.raw(this.i++) : undefined;
      return this.callback(id, at, name, args);
    }
    if (k === T.Href) this.i++;
    else if (k !== T.Str) return this.callback(id, at, this.alphaNum()[0]);
    const url = this.expectStr();
    let target: string | undefined;
    let tooltip: string | undefined;
    this.tested(T.Space);
    if (this.kind() === T.Space) {
      this.i++;
      this.tested2(T.LinkTarget, T.Str);
      if (this.kind() === T.LinkTarget) {
        db.setLink(id, url, this.span(at), this.raw(this.i++));
        return;
      }
      tooltip = this.expectStr(T.LinkTarget);
      if (this.kind() === T.Space) {
        this.i++;
        target = this.raw(this.expect(T.LinkTarget));
      }
    }
    db.setLink(id, url, this.span(at), target);
    if (tooltip !== undefined) db.setTooltip(id, tooltip);
  }

  /** `click id name(args) "tooltip"`, from the name on: the callback, for the AST. */
  private callback(id: string, at: number, name: string, args?: string): AstCallback {
    const { db } = this;
    this.tested(this.T.Space);
    const tooltip = this.kind() === this.T.Space ? (this.i++, this.expectStr()) : undefined;
    db.setClickEvent(id, name, this.span(at), args);
    if (tooltip !== undefined) db.setTooltip(id, tooltip);
    return args === undefined
      ? { targets: id.split(','), name }
      : { targets: id.split(','), name, args };
  }

  private simple(k: FlowSimpleKind, from: number, refsOut: string[]): FlowSimpleStmt {
    const r = this.span(from);
    const name = k.charAt(0).toLowerCase() + k.slice(1);
    this.st.statement(name, r);
    return { id: this.ids.statement(name), type: k, range: r, refs: refsOut };
  }

  /** One statement. Returns what v12's grammar adds to an enclosing block's list. */
  protected statement(collect: boolean, out: FlowStatement<X>[]): FlowDocItem {
    const { db, st, T, tb } = this;
    this.tested(tb.STATEMENT_KINDS);
    const t = this.kind();
    this.hint = tb.STATEMENT_HINTS[t];
    // An id starts a chain; none of the statement keywords below are in `ID`.
    if (inKindSet(tb.ID, t)) return this.chain(collect, out);
    const from = this.i;
    const refList: string[] = [];
    let stmt: FlowSimpleStmt;
    switch (t) {
      case T.Style: {
        this.i++;
        this.expect(T.Space);
        const [id, r] = this.idString();
        this.nodeSymbol(id, r);
        refList.push(id);
        this.expect(T.Space);
        const styles = this.stylesOpt();
        const known = db.vertices.has(id);
        db.addVertex(id, this.nodeAst(id), r, { styles });
        stmt = this.simple('Style', from, refList);
        if (!known && db.vertices.has(id)) this.#styledOnly.set(id, stmt.id);
        break;
      }
      case T.LinkStyle:
        this.linkStyleStatement();
        stmt = this.simple('LinkStyle', from, refList);
        break;
      case T.ClassDef: {
        this.i++;
        this.expect(T.Space);
        const [id, r] = this.idString();
        this.expect(T.Space);
        const styles = this.stylesOpt();
        this.refs(id, r, refList, (part, pr) => st.symbol(part, 'class', pr, 'def'));
        db.addClass(id, styles);
        stmt = this.simple('ClassDef', from, refList);
        break;
      }
      case T.Class: {
        this.i++;
        this.expect(T.Space);
        const [targets, r] = this.idString();
        this.expect(T.Space);
        const [cls, cr] = this.idString();
        this.refs(targets, r, refList, (part, pr) => {
          if (!db.vertices.has(part) && db.hasEdge(part)) this.edgeSymbol(part, pr);
          else st.symbol(part, 'node', pr, 'ref');
        });
        st.symbol(cls, 'class', cr, 'ref');
        refList.push(cls);
        db.setClass(targets, cls);
        stmt = this.simple('Class', from, refList);
        break;
      }
      case T.Click: {
        const callback = this.clickStatement(refList);
        stmt = this.simple('Click', from, refList);
        if (callback !== undefined) stmt.callback = callback;
        break;
      }
      case T.DirectionTB:
      case T.DirectionBT:
      case T.DirectionRL:
      case T.DirectionLR:
      case T.DirectionTD:
        // The token runs to the line end.
        this.i++;
        out.push(this.simple('Direction', from, refList));
        return { stmt: 'dir', value: FLOW_DIRECTIONS[t - T.DirectionTB] ?? 'TB' };
      default:
        return (
          this.accStatement(t, out) ?? this.ownStatement(t, out) ?? this.fail(tb.STATEMENT_START)
        );
    }
    out.push(stmt);
    this.separator();
    return NO_ITEMS;
  }

  /** `accTitle`, `accDescr` and `accDescr { … }`: the value, or `undefined` for another kind. */
  private accStatement(t: number, out: FlowStatement<X>[]): string | undefined {
    const { db, T } = this;
    const from = this.i;
    let value: string;
    if (t === T.AccTitle) {
      this.i++;
      value = this.raw(this.expect(T.AccTitleValue)).trim();
      db.setAccTitle(value);
    } else if (t === T.AccDescr) {
      this.i++;
      value = this.raw(this.expect(T.AccDescrValue)).trim();
      db.setAccDescription(value);
    } else if (t === T.AccDescrMultilineValue) {
      value = this.raw(this.i++).trim();
      db.setAccDescription(value);
    } else return undefined;
    out.push(this.simple(t === T.AccTitle ? 'AccTitle' : 'AccDescr', from, []));
    return value;
  }

  /** A chain statement; the cursor is on an id. */
  private chain(collect: boolean, out: FlowStatement<X>[]): readonly string[] {
    const from = this.i;
    const children: FlowChainStmt['children'] = [];
    const nodes = this.vertexStatement(collect, children);
    const r = this.span(from);
    this.st.statement('chain', r);
    out.push({ id: `chain:${++this.#chainCount}`, type: 'Chain', range: r, children });
    this.separator();
    return nodes;
  }

  // ---- the document and the header ----------------------------------------------------

  private nextDocToken(): number {
    let t = this.kind();
    if (!this.probe) while (this.blankItem(t)) t = this.kind();
    else {
      this.tested(this.tb.DOC_KINDS);
      if (this.frames.length > 0) this.tested(this.T.End);
    }
    return t;
  }

  protected document(): void {
    for (;;) {
      const t = this.nextDocToken();
      if (t === Kind.EOF) break;
      try {
        this.documentItem(t);
      } catch (e) {
        if (e !== STOP) throw e;
        this.recover();
      }
    }
    this.closeOpenBlocks();
    for (const [name, ast] of this.#styledOnly) {
      const vertex = this.db.vertices.get(name);
      if (vertex) vertex.ast = ast;
    }
  }

  /** What starts with the token kind `t` at the cursor: an `end`, a blank, a block or a statement. */
  private documentItem(t: number): void {
    if (t === this.T.NodeString) {
      this.hint = undefined;
      const item = this.chain(this.collect, this.body);
      if (this.collect && item.length > 0) this.list.push(item);
      return;
    }
    if (t === this.T.End) {
      this.closeEnd();
      return;
    }
    if ((this.probe && this.blankItem(t)) || this.block(t)) return;
    const item = this.statement(this.collect, this.body);
    if (this.collect && (typeof item !== 'object' || 'stmt' in item || item.length > 0))
      this.list.push(item);
  }

  /** Consume a separator or blank of kind `t` between statements; false for another kind. */
  private blankItem(t: number): boolean {
    const { T } = this;
    if (t !== T.Semi && t !== Kind.Newline && t !== T.Space && t !== T.Eof) return false;
    if (this.collect && t === T.Semi) this.list.push(';');
    this.i++;
    return true;
  }

  /**
   * The header: blanks, the keyword and a direction. `noKeyword` is the hint for a text that
   * starts with something else.
   */
  protected header(noKeyword: string): void {
    const { db, st, T, tb } = this;
    for (;;) {
      this.tested(tb.HEADER_START);
      if (!inKindSet(tb.HEADER_SKIP, this.kind())) break;
      this.i++;
    }
    const from = this.i;
    try {
      this.tested(T.Graph);
      if (this.kind() !== T.Graph) this.fail([T.Graph], noKeyword);
      this.i++;
      this.tested2(T.NoDir, T.Dir);
      if (this.kind() === T.NoDir) {
        this.i++;
        db.setDirection('TB');
      } else db.setDirection(this.headerDirection());
      const r = { start: this.start(from), end: this.end(from + 1) };
      if (this.kind(from + 1) === T.NoDir) r.end = this.end(from);
      st.statement('header', r);
      const h: FlowHeader = {
        id: this.ids.statement('header'),
        type: 'Header',
        range: r,
        keyword: this.raw(from),
        direction: db.direction,
      };
      this.children.push(h);
    } catch (e) {
      if (e !== STOP) throw e;
      this.recover();
    }
  }

  /** The header's direction and the end of its line. */
  private headerDirection(): string {
    const { T, tb } = this;
    if (this.kind() === Kind.Error) this.unknownDirection();
    const dir = this.raw(this.expect(T.Dir, T.NoDir));
    this.tested(tb.BLOCK_HEADER);
    let t = this.kind();
    if (t === T.Space) {
      do {
        this.i++;
        this.tested2(T.Space, Kind.Newline);
      } while (this.kind() === T.Space);
      t = this.kind();
      if (t !== Kind.Newline) this.fail([Kind.Newline]);
    } else if (!inKindSet(tb.AFTER_DIR_END, t)) this.fail(tb.AFTER_DIR_WANT);
    this.i++;
    return dir;
  }

  /** The word after the header keyword that is no direction. */
  private unknownDirection(): never {
    const { src, tb } = this;
    let w = this.start(this.i);
    while (w < src.length && /\s/.test(src[w] ?? '')) w++;
    let e = w;
    while (e < src.length && !/\s/.test(src[e] ?? '')) e++;
    // A direction was expected across the word, which may lex as several tokens.
    const { probe, tokens } = this;
    if (probe !== undefined) {
      for (let j = this.i; j < tokens.length && this.start(j) < e; j++) {
        if (probe.isAt(tokens, j, this.viewFrom))
          probe.tested([this.T.NoDir, this.T.Dir], this.start(j));
      }
    }
    this.notDirection(w);
    this.st.diagnostics.error(
      'UNKNOWN_DIRECTION',
      `Unknown direction \`${src.slice(w, e)}\`: use TB, TD, BT, LR or RL (or \`>\`, \`<\`, \`^\`, \`v\`).`,
      { start: w, end: e },
      { expected: tb.EXPECTED.names([this.T.Dir]) }
    );
    throw STOP;
  }

  // ---- the result ---------------------------------------------------------------------

  /**
   * The parse result for `model`: `CALLBACK_IGNORED` when it has callbacks nothing claims,
   * and the document node.
   */
  protected result<M extends FlowModelLike>(model: M): ParseResult<M, FlowDocumentNode<X>> {
    const { st, src, options } = this;
    if (model.callbacks.length > 0 && !options.claims?.includes('callbacks')) {
      const first = model.callbacks[0];
      const d = st.diagnostics.warning(
        'CALLBACK_IGNORED',
        '`click … callback` and `call` are ignored: install the interactions plugin to run callbacks.',
        first?.range ?? { start: 0, end: 0 }
      );
      model.warnings.push(d);
    }
    const ast: FlowDocumentNode<X> = {
      id: 'doc',
      type: 'Document',
      range: { start: this.pre.bodyStart, end: src.length },
      children: this.children,
    };
    return st.result(model, ast, this.fullTokens, options, this.probe);
  }
}

/** The document node of a dialect whose own statement nodes are `X`. */
export interface FlowDocumentNode<X extends AstNode<string>> extends AstNode<'Document'> {
  children: FlowStatement<X>[];
}
