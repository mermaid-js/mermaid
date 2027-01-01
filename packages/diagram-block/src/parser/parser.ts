// cspell:words LALR
/**
 * Block parser: recursive descent over the {@link lex} tokens (gated against v12's jison lexer,
 * #553), producing a {@link BlockModel}, the typed AST, symbols, statement spans and
 * diagnostics (DESIGN §4.3). The model is built by {@link ModelBuilder} (`builder.ts`).
 *
 * The grammar is v12's `block.jison` (LALR), ported rule for rule; `grammar/block.ebnf` is the
 * normative form:
 *
 * ```
 * start         = BLOCK statement+ EOF
 * statement     = nodeStatement | COLUMNS | SPACE_BLOCK | composite | classDef | class | style
 *               | accTitle | accDescr
 * nodeStatement = node SIZE? (link node)*
 * composite     = "block:" nodeStatement statement+ "end" | BLOCK statement+ "end"
 * node          = NODE_ID (NODE_DSTART STR NODE_DEND | BLOCK_ARROW_START STR DIR+ BLOCK_ARROW_END)?
 * link          = LINK | START_LINK LINK_LABEL STR LINK
 * ```
 *
 * v12's lexer read `accTitle` and `accDescr` but no rule of its grammar took them; here they are
 * statements, as in the other types (#6524).
 *
 * Line breaks mean nothing (v12's `[\s]+` takes them), so statements need no separator. The
 * parser reads the tokens jison returned; the quotes of strings and markdown strings, the
 * bracket and parenthesis before a block arrow's directions, and `accDescr` with its braces,
 * for which jison returns none, are skipped like comments.
 *
 * Nesting is an explicit stack of open composites, not recursion, so depth costs nothing but
 * the stack (R-PARSE-7). The model is built in source order as statements are read (v12 walked
 * its tree in the same order); `style` statements apply at the end (D443). Every scan is linear
 * in the text it reads: an id list or a class line is walked once, with a moving offset.
 *
 * Unlike jison the parser does not stop at the first error (R-PARSE-4): it reports it, skips to
 * the next statement that starts on a later line, and carries on. A failed composite header
 * still opens the composite, so its `end` closes it (pitfall 8).
 *
 * With a probe (R-LANG-7, D95) the parser records the kinds it tests at the probed token at each
 * decision point (`expected.ts`); its mode is the lexer's start condition. Recovery stops it.
 */
import { LIMIT_CODES } from '@mermaid-js/core/limits';
import { Kind, NO_AST_ID } from '@mermaid-js/core/parser-kit';
import type { Range, StatementSpan } from '@mermaid-js/core/parser-kit';
import { eofNote, STOP } from '@mermaid-js/shared/parser/support';
import { finishDocument, parseWarnings } from '@mermaid-js/shared/parser/document';
import type {
  BlockCompositeNode,
  BlockEdgeNode,
  BlockLeafNode,
  BlockStatementNode,
  BlockTarget,
} from './ast.ts';
import type { BlockInput, EdgeLinkInput, OpenBlock } from './builder.ts';
import {
  ACC_DESCR_TEXT,
  ACC_TITLE_TEXT,
  BLOCK,
  CLASS_NAME,
  CLASS_STYLES,
  closerFor,
  COMPOSITE_ID,
  DEFAULT_HINT,
  depthLimitMessage,
  DIRECTION,
  DIRECTION_OR_CLOSE,
  EDGE_END,
  EDGE_LABEL,
  EMPTY_COMPOSITE_HINT,
  EMPTY_DIAGRAM_HINT,
  END_NONE_OPEN_HINT,
  END_WORD,
  HEADER,
  HEADER_HINT,
  hintFor,
  IDS,
  LABEL,
  STATEMENT,
  STATEMENT_OR_END,
  STYLES,
  UNCLOSED_BLOCK_MESSAGE,
  UNQUOTED_HINT,
  withHint,
} from './messages.ts';
import * as EXPECTED from './expected.ts';
import {
  BlockParserBase,
  type BlockAnyParseOptions,
  type BlockLeanParseOptions,
  type BlockLeanParseResult,
  type BlockParseOptions,
  type BlockParseResult,
} from './parser-base.ts';
import { esc, shapeType } from './text.ts';
import { T } from './tokens.ts';

export type {
  BlockAnyParseOptions,
  BlockLeanParseOptions,
  BlockLeanParseResult,
  BlockParseOptions,
  BlockParseResult,
};

/** Parse a block diagram. Never throws: problems are error diagnostics. */
export function parseBlock(src: string, options?: BlockParseOptions): BlockParseResult;
export function parseBlock(src: string, options: BlockLeanParseOptions): BlockLeanParseResult;
export function parseBlock(
  src: string,
  options: BlockAnyParseOptions
): BlockParseResult | BlockLeanParseResult;
export function parseBlock(
  src: string,
  options: BlockAnyParseOptions = {}
): BlockParseResult | BlockLeanParseResult {
  return new BlockParser(src, options).parse();
}

/** One open level: the top level or a composite's body. */
interface Frame {
  /** The composite whose body this is; undefined for the top level and a failed header. */
  block: OpenBlock | undefined;
  /** Where new blocks of this level go. */
  into: OpenBlock[];
  /** Where this level's AST nodes go. */
  ast: BlockStatementNode[];
  /** The composite's AST node and statement span. */
  node: BlockCompositeNode | undefined;
  span: StatementSpan | undefined;
  /** The opener's source offsets (`block:` or `block`), or -1 for the top level. */
  openerStart: number;
  openerEnd: number;
  /** Statements read in it, failed ones included. */
  statements: number;
}

/** A node as read: its id, then its shape and size (mutated in place). */
interface NodeParts extends BlockInput {
  name: string;
  nameAt: number;
  start: number;
  end: number;
  typeStr: string | undefined;
  label: string | undefined;
  markdown: true | undefined;
  directions: string[] | undefined;
}

/** A link as read. */
interface LinkParts extends EdgeLinkInput {
  link: string;
  label: string | undefined;
  markdown: true | undefined;
  start: number;
  end: number;
}

/** A `nodeStatement` as read. `links` is allocated only when a link follows. */
interface Chain {
  first: NodeParts;
  spanValue: number | undefined;
  spanStart: number;
  spanEnd: number;
  links: [LinkParts, NodeParts][] | undefined;
  failed: boolean;
}

/**
 * One parse. Each grammar rule is a method; a rule that fails records a diagnostic and throws
 * {@link STOP}, and the statement loop recovers.
 */
class BlockParser extends BlockParserBase {
  private readonly doc: BlockStatementNode[] = [];
  private readonly frames: Frame[];
  private topFrame: Frame;
  private depthReported = false;
  private sawEof = false;

  constructor(src: string, options: BlockAnyParseOptions) {
    super(src, options);
    const root: Frame = {
      block: undefined,
      into: this.builder.top,
      ast: this.doc,
      node: undefined,
      span: undefined,
      openerStart: -1,
      openerEnd: -1,
      statements: 0,
    };
    this.frames = [root];
    this.topFrame = root;
  }

  parse(): BlockParseResult | BlockLeanParseResult {
    this.start();
    this.document();
    this.builder.finish();
    const { st, pre, src } = this;
    if (st.diagnostics.list.length > 1)
      st.diagnostics.list.sort((a, b) => a.range.start - b.range.start);
    const warnings = st.diagnostics.list.length === 0 ? [] : parseWarnings(st);
    const model = this.builder.model(warnings);
    if (this.lean) return st.leanResult(model);
    return finishDocument(
      st,
      model,
      { start: pre.bodyStart, end: src.length, children: this.doc },
      this.tokens,
      this.keepTokens ? { keepTokens: true } : {},
      this.probe
    );
  }

  // ---- grammar ------------------------------------------------------------------------

  /** `start`: the header. Without it the rest is still read. */
  private start(): void {
    this.tested(T.Block);
    if (this.curKind === T.Block) {
      if (!this.lean) this.st.statement('header', this.curRange());
      this.next();
      return;
    }
    const from = this.starts[this.pos] ?? 0;
    try {
      this.fail(HEADER, HEADER_HINT);
    } catch (error) {
      if (error !== STOP) throw error;
      this.recover(Math.max(from, this.lastError()));
    }
  }

  /** `document`: statements to the end, `end` closing the innermost composite. */
  private document(): void {
    for (;;) {
      // `end` closes a composite that holds a statement (an empty one is an error).
      this.tested(
        this.frames.length > 1 && this.topFrame.statements > 0
          ? EXPECTED.BODY_KINDS
          : EXPECTED.STATEMENT_KINDS
      );
      const k = this.curKind;
      if (k === Kind.EOF) {
        if (!this.sawEof && !this.st.diagnostics.hasErrors) this.recoverEndsOpen();
        return;
      }
      if (k === T.Eof) {
        this.sawEof = true;
        this.atEnd();
        this.next();
        continue;
      }
      if (k === T.End) {
        this.close();
        continue;
      }
      this.topFrame.statements++;
      this.runStatement();
    }
  }

  /** Run one statement with recovery on {@link STOP}. */
  private runStatement(): void {
    const from = this.starts[this.pos] ?? 0;
    try {
      this.statement();
    } catch (error) {
      if (error !== STOP) throw error;
      this.recover(Math.max(from, this.lastError()));
    }
  }

  /** Report an empty diagram at `curStart` and recover. */
  private failEmptyDiagram(curStart: number): void {
    try {
      this.fail(STATEMENT, EMPTY_DIAGRAM_HINT);
    } catch (error) {
      if (error !== STOP) throw error;
      this.recover(Math.max(curStart, this.lastError()));
    }
  }

  /** Report one composite left open at EOF and close its AST/span if non-lean. */
  private closeUnclosed(f: Frame, curStart: number): void {
    const opener =
      f.openerStart >= 0 ? { start: f.openerStart, end: f.openerEnd } : this.curRange();
    this.st.diagnostics.error('UNCLOSED_BLOCK', UNCLOSED_BLOCK_MESSAGE, opener, eofNote(this.src));
    if (this.lean) return;
    if (f.span) this.st.endStatement(f.span, curStart);
    if (f.node) f.node.range = { start: f.node.range.start, end: curStart };
  }

  /** The end of the text: every composite still open is missing its `end`. */
  private atEnd(): void {
    const { frames } = this;
    const curStart = this.starts[this.pos] ?? 0;
    if (frames.length === 1 && frames[0]?.statements === 0) this.failEmptyDiagram(curStart);
    while (frames.length > 1) {
      const f = frames.pop()!;
      this.topFrame = frames[frames.length - 1]!;
      this.closeUnclosed(f, curStart);
    }
  }

  /** `end`: close the innermost composite. */
  private close(): void {
    const { frames } = this;
    const j = this.next();
    const f = this.topFrame;
    if (frames.length === 1) {
      const d = this.st.diagnostics.unexpected('UNEXPECTED', this.range(j), STATEMENT, END_WORD);
      d.message = withHint(d.message, END_NONE_OPEN_HINT);
      return;
    }
    if (f.statements === 0) {
      const d = this.st.diagnostics.unexpected('UNEXPECTED', this.range(j), STATEMENT, END_WORD);
      d.message = withHint(d.message, EMPTY_COMPOSITE_HINT);
    }
    frames.pop();
    this.topFrame = frames[frames.length - 1]!;
    if (!this.lean) {
      const end = this.tightEnd(j);
      if (f.span) this.st.endStatement(f.span, end);
      if (f.node) f.node.range = { start: f.node.range.start, end };
    }
  }

  /** `statement`. */
  private statement(): void {
    switch (this.curKind) {
      case T.NodeId:
        this.nodeStatement();
        return;
      case T.Columns:
        this.columnsStatement();
        return;
      case T.SpaceBlock:
        this.spaceStatement();
        return;
      case T.IdBlock:
        this.composite(true);
        return;
      case T.Block:
        this.composite(false);
        return;
      case T.ClassDef:
        this.classDef();
        return;
      case T.Class:
        this.classStatement();
        return;
      case T.Style:
        this.styleStatement();
        return;
      case T.AccTitle:
      case T.AccDescr:
        this.accLine();
        return;
      case T.AccDescrMultilineValue:
        this.accBlock();
        return;
      default:
        this.fail(this.frames.length > 1 ? STATEMENT_OR_END : STATEMENT, hintFor(this.curKind));
    }
  }

  /** `acc_title acc_title_value` or `acc_descr acc_descr_value`. */
  private accLine(): void {
    const j = this.next();
    const title = this.kinds[j] === T.AccTitle;
    // Blanks and line breaks after the `:` are part of the keyword, so only the end has no text.
    if (this.emptyToken()) this.endsOpen(title ? ACC_TITLE_TEXT : ACC_DESCR_TEXT);
    const value = this.next();
    this.setAccessible(title, value, this.starts[j] ?? 0, this.ends[value] ?? 0);
  }

  /** `acc_descr_multiline_value`, the text of `accDescr { … }`. */
  private accBlock(): void {
    // The lexer reads an empty text at the end when no `}` closed the block.
    if (this.emptyToken()) this.endsOpen(STATEMENT);
    const value = this.next();
    if (this.curKind === T.AccDescrMultilineValue && this.emptyToken()) this.endsOpen(STATEMENT);
    let open = value;
    let close = value;
    if (!this.lean) {
      while (this.kinds[open] !== T.AccDescrMultiline) open--;
      while (this.kinds[close] !== T.AccDescrMultilineEnd) close++;
    }
    this.setAccessible(false, value, this.starts[open] ?? 0, this.ends[close] ?? 0);
  }

  /** Set the title or description to token `value`'s text; the last one written wins. */
  private setAccessible(title: boolean, value: number, start: number, end: number): void {
    const text = this.raw(value).trim();
    // As v12's common DB: the lines of a description lose their indent.
    const set = title ? text : text.replace(/\n\s+/g, '\n');
    if (title) this.builder.accTitle = set;
    else this.builder.accDescr = set;
    if (this.lean) return;
    this.topFrame.ast.push({
      id: this.st.ids.statement(title ? 'accTitle' : 'accDescr'),
      type: title ? 'AccTitle' : 'AccDescr',
      range: { start, end: this.trimEnd(start, end) },
      text: set,
    });
  }

  /** `nodeStatement`, built into the current level as far as it got. */
  private nodeStatement(): void {
    const frame = this.topFrame;
    const chain = this.chain();
    this.applyChain(chain, frame);
    if (chain.failed) throw STOP;
  }

  /**
   * `node [ SIZE ] { link node }`, at an id: the parts read, and whether it failed (the error is
   * recorded), so the blocks before an error still reach the model.
   */
  private chain(): Chain {
    const first = this.nodeId();
    const chain: Chain = {
      first,
      spanValue: undefined,
      spanStart: 0,
      spanEnd: 0,
      links: undefined,
      failed: false,
    };
    try {
      this.withShape(first);
      this.tested(EXPECTED.SIZE_KINDS);
      if (this.curKind === T.Size) {
        const j = this.next();
        const spanEnd = this.ends[j] ?? 0;
        chain.spanValue = parseInt(this.raw(j), 10);
        chain.spanStart = this.starts[j] ?? 0;
        chain.spanEnd = spanEnd;
        first.end = spanEnd;
      }
      for (;;) {
        this.tested(EXPECTED.LINK_KINDS);
        if (this.curKind !== T.Link && this.curKind !== T.StartLink) break;
        const link = this.link();
        this.tested(T.NodeId);
        if (this.curKind !== T.NodeId) this.fail(BLOCK);
        const next = this.nodeId();
        (chain.links ??= []).push([link, next]);
        this.withShape(next);
      }
    } catch (error) {
      if (error !== STOP) throw error;
      chain.failed = true;
    }
    return chain;
  }

  /** The id of a `node`. */
  private nodeId(): NodeParts {
    const j = this.next();
    return {
      name: this.raw(j),
      nameAt: j,
      start: this.starts[j] ?? 0,
      end: this.ends[j] ?? 0,
      typeStr: undefined,
      label: undefined,
      markdown: undefined,
      directions: undefined,
    };
  }

  /** Read the optional shape or block arrow after `node`, mutating `node` in place. */
  private withShape(node: NodeParts): void {
    this.tested(EXPECTED.SHAPE_KINDS);
    if (this.curKind === T.NodeDStart) this.readShape(node);
    else if (this.curKind === T.BlockArrowStart) this.readBlockArrow(node);
  }

  /**
   * Read a shape's or block arrow's label token: a string, or a markdown string (#1401;
   * v12's grammar took only a string). Returns the token index without mutating `node` so a
   * failed shape leaves the ID-only mention intact.
   */
  private readLabelToken(): number {
    this.tested(EXPECTED.LABEL_KINDS);
    const k = this.curKind;
    if (k !== T.Str && k !== T.MdStr) this.fail(LABEL, UNQUOTED_HINT);
    return this.next();
  }

  /** `NODE_DSTART (STR | MD_STR) NODE_DEND`. */
  private readShape(node: NodeParts): void {
    const open = this.raw(this.next());
    const labelTok = this.readLabelToken();
    this.tested(T.NodeDEnd);
    if (this.curKind !== T.NodeDEnd) this.fail(closerFor(open));
    const close = this.next();
    if (this.kinds[labelTok] === T.MdStr) node.markdown = true;
    node.label = this.raw(labelTok);
    node.typeStr = open + this.raw(close);
    node.end = this.ends[close] ?? 0;
  }

  /** `BLOCK_ARROW_START (STR | MD_STR) DIR+ BLOCK_ARROW_END`. */
  private readBlockArrow(node: NodeParts): void {
    this.next();
    const labelTok = this.readLabelToken();
    this.tested(EXPECTED.DIR_KINDS);
    if (this.curKind !== T.Dir) this.fail(DIRECTION);
    const directions: string[] = [];
    for (;;) {
      directions.push(this.raw(this.next()));
      this.tested(EXPECTED.DIR_OR_CLOSE_KINDS);
      if (this.curKind !== T.Dir) break;
    }
    if (this.curKind !== T.BlockArrowEnd) this.fail(DIRECTION_OR_CLOSE);
    const close = this.next();
    if (this.kinds[labelTok] === T.MdStr) node.markdown = true;
    node.label = this.raw(labelTok);
    node.typeStr = '<[]>';
    node.directions = directions;
    node.end = this.lean ? (this.ends[close] ?? 0) : this.tightEnd(close);
  }

  /**
   * `link`: `LINK`, or `START_LINK LINK_LABEL STR LINK`, or `START_LINK MD_STR LINK` (#1401; v12's
   * grammar took no markdown string, and its lexer returns no `LINK_LABEL` before one).
   */
  private link(): LinkParts {
    const j = this.next();
    const start = this.starts[j] ?? 0;
    if (this.kinds[j] === T.Link) {
      return {
        link: this.raw(j),
        label: undefined,
        markdown: undefined,
        start,
        end: this.lean ? (this.ends[j] ?? 0) : this.tightEnd(j),
      };
    }
    this.tested(EXPECTED.EDGE_LABEL_KINDS);
    const markdown = this.curKind === T.MdStr ? (true as const) : undefined;
    if (!markdown) {
      if (this.curKind !== T.LinkLabel) this.fail(EDGE_LABEL);
      this.next();
      this.tested(T.Str);
      if (this.curKind !== T.Str) this.fail(EDGE_LABEL);
    }
    const label = this.raw(this.next());
    this.tested(T.Link);
    if (this.curKind !== T.Link) this.fail(EDGE_END);
    const close = this.next();
    return {
      link: this.raw(close),
      label,
      markdown,
      start,
      end: this.lean ? (this.ends[close] ?? 0) : this.tightEnd(close),
    };
  }

  /**
   * v12's three-element chain result, fixed (D442): every node is a block, every link an edge.
   * As in v12, a span after the first node only counts when no link follows.
   */
  private applyChain(chain: Chain, frame: Frame): void {
    const { first, spanValue, links } = chain;
    const width =
      spanValue === undefined
        ? undefined
        : this.builder.span(spanValue, chain.spanStart, chain.spanEnd);
    this.mention(first, frame, links === undefined ? width : undefined, spanValue);
    if (links !== undefined) this.links(first, links, frame);
  }

  /** The edges and later blocks of a chain after `first`. */
  private links(first: NodeParts, links: readonly [LinkParts, NodeParts][], frame: Frame): void {
    let prev = first;
    for (const [link, next] of links) {
      this.edge(prev.name, next.name, link, frame);
      this.mention(next, frame, undefined, undefined);
      prev = next;
    }
  }

  /** Record a block symbol and return its full-parse AST id and name range. */
  private recordBlockMention(
    name: string,
    nameAt: number,
    existing: OpenBlock | undefined
  ): { id: string; nameRange: Range } {
    const nameRange = this.range(nameAt);
    this.st.symbol(name, 'block', nameRange, existing ? 'ref' : 'def');
    const id = existing ? this.nextBlockMention(name, existing.ast) : `block:${esc(name)}`;
    return { id, nameRange };
  }

  /** A block mention: its AST node and symbol, and the block it declares or merges into. */
  private mention(
    parts: NodeParts,
    frame: Frame,
    span: number | undefined,
    written: number | undefined
  ): void {
    const { name } = parts;
    const existing = this.builder.get(name);
    const type = shapeType(parts.typeStr);
    if (this.lean) {
      if (existing) this.builder.mergeMention(existing, type, parts);
      else {
        const ast = this.astIds ? `block:${esc(name)}` : NO_AST_ID;
        this.builder.createMention(ast, type, parts, span, frame.into);
      }
      return;
    }
    const { id, nameRange } = this.recordBlockMention(name, parts.nameAt, existing);
    const node: BlockLeafNode = {
      id,
      type: 'Block',
      range: { start: parts.start, end: parts.end },
      name,
      nameRange,
    };
    if (parts.typeStr !== undefined) node.shape = parts.typeStr;
    if (parts.label !== undefined) node.label = parts.label;
    if (written !== undefined) node.span = written;
    if (parts.directions) node.directions = parts.directions;
    frame.ast.push(node);
    if (existing) this.builder.mergeMention(existing, type, parts);
    else this.builder.createMention(id, type, parts, span, frame.into);
  }

  /** An edge from `start` to `end`: its AST node and the model's edge (one count for both). */
  private edge(start: string, end: string, link: LinkParts, frame: Frame): void {
    const n = this.countEdge(start, end);
    let ast: string;
    if (this.astIds) {
      const base = `edge:${esc(start)}->${esc(end)}`;
      ast = n === 1 ? base : `${base}@${n}`;
    } else {
      ast = NO_AST_ID;
    }
    if (!this.lean) {
      const node: BlockEdgeNode = {
        id: ast,
        type: 'Edge',
        range: { start: link.start, end: link.end },
        start,
        end,
        link: link.link.trim(),
      };
      if (link.label !== undefined) node.label = link.label;
      frame.ast.push(node);
    }
    this.builder.edge(ast, n, start, end, link);
  }

  /** `COLUMNS`: the level's column count, the last one winning (D445: `columns 0` is auto). */
  private columnsStatement(): void {
    const j = this.next();
    const start = this.starts[j] ?? 0;
    const end = this.ends[j] ?? 0;
    const written = parseInt(this.raw(j), 10);
    const frame = this.topFrame;
    if (!this.lean) {
      frame.ast.push({
        id: this.st.ids.statement('columns'),
        type: 'Columns',
        range: { start, end },
        columns: written,
      });
    }
    this.builder.setColumns(written, start, end, frame.block, this.frames.length === 1);
  }

  /** `SPACE_BLOCK`: `space` or `space:n`, n cells (D445: capped). */
  private spaceStatement(): void {
    const j = this.next();
    const id = this.builder.nextId();
    const ast = this.astIds ? `block:${id}` : NO_AST_ID;
    const written = parseInt(this.raw(j), 10);
    const start = this.starts[j] ?? 0;
    const end = this.ends[j] ?? 0;
    if (!this.lean) {
      this.topFrame.ast.push({ id: ast, type: 'Space', range: { start, end }, cells: written });
    }
    this.builder.space(ast, id, written, this.topFrame.into, start, end);
  }

  /**
   * `"block:" nodeStatement statement+ "end"` or `BLOCK statement+ "end"`: opens the body. A
   * header that fails still opens it, so its `end` closes it (pitfall 8).
   */
  private composite(withId: boolean): void {
    const parent = this.topFrame;
    const j = this.next();
    const openerStart = this.starts[j] ?? 0;
    const openerEnd = this.ends[j] ?? 0;
    const span = this.lean ? undefined : this.st.beginStatement('composite', openerStart);
    if (!withId) {
      const id = this.builder.nextId();
      const ast = this.astIds ? `block:${id}` : NO_AST_ID;
      let node: BlockCompositeNode | undefined;
      if (!this.lean) {
        node = {
          id: ast,
          type: 'Composite',
          range: { start: openerStart, end: openerEnd },
          children: [],
        };
        parent.ast.push(node);
      }
      const block = this.builder.anonymous(ast, id, parent.into, openerStart, openerEnd);
      this.open({
        block,
        into: block.children,
        ast: node ? node.children : parent.ast,
        node,
        span,
        openerStart,
        openerEnd,
        statements: 0,
      });
      return;
    }
    this.tested(T.NodeId);
    if (this.curKind !== T.NodeId) {
      this.open({
        block: undefined,
        into: parent.into,
        ast: parent.ast,
        node: undefined,
        span,
        openerStart,
        openerEnd,
        statements: 1,
      });
      this.fail(COMPOSITE_ID);
    }
    const chain = this.chain();
    this.header(chain, parent, openerStart, openerEnd, span);
    if (chain.failed) throw STOP;
  }

  /** Build the AST node and symbol for a named composite header (full parse only). */
  private headerNode(
    parts: Chain,
    existing: OpenBlock | undefined,
    openerStart: number
  ): BlockCompositeNode {
    const { first } = parts;
    const { id, nameRange } = this.recordBlockMention(first.name, first.nameAt, existing);
    const node: BlockCompositeNode = {
      id,
      type: 'Composite',
      range: { start: openerStart, end: first.end },
      name: first.name,
      nameRange,
      children: [],
    };
    if (first.typeStr !== undefined) node.shape = first.typeStr;
    if (first.label !== undefined) node.label = first.label;
    if (parts.spanValue !== undefined) node.span = parts.spanValue;
    return node;
  }

  /**
   * A composite's header: the composite is the header's first block (v12 merged a composite
   * into the block of its id). The rest of a chain (`block:a --> b`) stands at the level around
   * it, in the model and in the AST alike (v12 lost it; GAPS #554, pending a D-id).
   */
  private header(
    parts: Chain,
    parent: Frame,
    openerStart: number,
    openerEnd: number,
    span: StatementSpan | undefined
  ): void {
    const { first, links } = parts;
    const existing = this.builder.get(first.name);
    const width =
      parts.spanValue !== undefined && !existing
        ? this.builder.span(parts.spanValue, parts.spanStart, parts.spanEnd)
        : undefined;
    const node = this.lean ? undefined : this.headerNode(parts, existing, openerStart);
    if (node) parent.ast.push(node);
    let id: string;
    if (node) id = node.id;
    else id = !existing && this.astIds ? `block:${esc(first.name)}` : NO_AST_ID;
    const block = existing
      ? this.builder.mergeComposite(existing, first)
      : this.builder.createComposite(
          id,
          first,
          links === undefined ? width : undefined,
          parent.into
        );
    if (links !== undefined) this.links(first, links, parent);
    this.open({
      block,
      into: block.children,
      ast: node ? node.children : parent.ast,
      node,
      span,
      openerStart,
      openerEnd,
      statements: 0,
    });
  }

  private open(frame: Frame): void {
    this.frames.push(frame);
    this.topFrame = frame;
    if (this.frames.length - 1 > this.maxDepth && !this.depthReported) {
      this.depthReported = true;
      const message = depthLimitMessage(this.maxDepth);
      const opener =
        frame.openerStart >= 0
          ? { start: frame.openerStart, end: frame.openerEnd }
          : this.curRange();
      this.st.diagnostics.error(LIMIT_CODES.maxDepth, message, opener);
    }
  }

  /** `classDef CLASSDEF_ID CLASSDEF_STYLEOPTS`: v12 `addStyleClass`. */
  private classDef(): void {
    const start = this.next();
    this.tested(T.ClassDefId);
    if (this.curKind === T.DefaultClassDefId) this.fail(CLASS_NAME, DEFAULT_HINT);
    if (this.curKind !== T.ClassDefId) this.fail(CLASS_NAME);
    const idTok = this.next();
    const idText = this.raw(idTok);
    this.tested(T.ClassDefStyleOpts);
    if (this.curKind !== T.ClassDefStyleOpts) this.fail(CLASS_STYLES);
    const cssTok = this.next();
    const css = this.raw(cssTok).trim();
    if (this.lean) {
      this.builder.classDef(idText.trim(), css);
      return;
    }
    const [name, at] = BlockParser.trimmed(idText);
    const nameRange = BlockParser.rangeIn(this.sourceOf(idTok, idText), at, name.length);
    const { id, n } = this.nextClassDefId(name);
    this.st.symbol(name, 'class', nameRange, n === 1 ? 'def' : 'ref');
    const range = { start: this.starts[start] ?? 0, end: this.ends[cssTok] ?? 0 };
    this.topFrame.ast.push({ id, type: 'ClassDef', range, name, nameRange, css });
    this.builder.classDef(name, css);
  }

  /**
   * The ids of a `class` or `style` line (`a, b`), trimmed (D442), with their ranges: one walk
   * of the list with a moving offset.
   */
  private targets(j: number): BlockTarget[] {
    const text = this.raw(j);
    const source = this.sourceOf(j, text);
    const out: BlockTarget[] = [];
    let at = 0;
    for (const part of text.split(',')) {
      const [name, from] = BlockParser.trimmed(part);
      if (name !== '')
        out.push({ name, range: BlockParser.rangeIn(source, at + from, name.length) });
      at += part.length + 1;
    }
    return out;
  }

  /** `class CLASSENTITY_IDS STYLECLASS`: v12 `setCssClass`, on later ids too (D442). */
  private classStatement(): void {
    const start = this.next();
    this.tested(T.ClassEntityIds);
    if (this.curKind !== T.ClassEntityIds) this.fail(IDS);
    const idsTok = this.next();
    this.tested(T.StyleClass);
    if (this.curKind !== T.StyleClass) this.fail(CLASS_NAME);
    const nameTok = this.next();
    const text = this.raw(nameTok);
    const className = text.trim();
    if (this.lean) {
      for (const part of this.raw(idsTok).split(',')) {
        const name = part.trim();
        if (name !== '') this.builder.addClass(name, className);
      }
      return;
    }
    const targets = this.targets(idsTok);
    const range = { start: this.starts[start] ?? 0, end: this.ends[nameTok] ?? 0 };
    const id = this.st.ids.statement('class');
    this.topFrame.ast.push({ id, type: 'Class', range, targets, className });
    for (const t of targets) this.st.symbol(t.name, 'block', t.range, 'ref');
    const source = this.sourceOf(nameTok, text);
    for (const m of text.matchAll(/\S+/g))
      this.st.symbol(m[0], 'class', BlockParser.rangeIn(source, m.index, m[0].length), 'ref');
    this.builder.classes(targets, className);
  }

  /** `style STYLE_ENTITY_IDS STYLE_DEFINITION_DATA`: applied after every statement (D443). */
  private styleStatement(): void {
    const start = this.next();
    this.tested(T.StyleEntityIds);
    if (this.curKind !== T.StyleEntityIds) this.fail(IDS);
    const idsTok = this.next();
    this.tested(T.StyleDefinitionData);
    if (this.curKind !== T.StyleDefinitionData) this.fail(STYLES);
    const dataTok = this.next();
    const styles = this.raw(dataTok).trim();
    const targets = this.targets(idsTok);
    if (!this.lean) {
      const range = { start: this.starts[start] ?? 0, end: this.ends[dataTok] ?? 0 };
      const id = this.st.ids.statement('style');
      this.topFrame.ast.push({ id, type: 'Style', range, targets, styles });
      for (const t of targets) this.st.symbol(t.name, 'block', t.range, 'ref');
    }
    this.builder.style(targets, styles);
  }
}
