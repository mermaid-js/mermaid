/**
 * Flowchart parser: recursive descent over the {@link lex} tokens, producing a
 * {@link FlowModel}, the typed AST, symbols, statement spans and diagnostics (DESIGN §4.3).
 *
 * The grammar is v12's `flow.jison` (LALR); the descent follows the reference implementation's port
 * of it (`src/diagrams/flowchart/parser.ts` @ 3a2f075), so it accepts and rejects what jison does.
 * Unlike jison it does not stop at the first error: it reports it, skips to the next statement
 * boundary and carries on (R-PARSE-4). An unclosed label or string, which swallows the rest of the
 * text, is reported at its opener and lexing restarts on the following line.
 *
 * The rules flowchart shares with the grammars cut from it (tokens, errors and recovery,
 * vertices, links, chains, the one-line statements, the header) are the flow family's
 * (`@mermaid-js/shared/parser/flow`); here are flowchart's own: its tables, `subgraph … end`,
 * how it reads `@{ … }`, and the parse.
 */
// cspell:words LALR
import type { Side } from '@mermaid-js/core/layout';
import { Kind } from '@mermaid-js/core/parser-kit';
import { eofNote, STOP } from '@mermaid-js/shared/parser/support';
import type {
  AstId,
  ParseOptions,
  ParseResult,
  ParseState,
  Range,
} from '@mermaid-js/core/parser-kit';
import { LIMIT_CODES } from '@mermaid-js/core/limits';
import { isYamlMap } from '@mermaid-js/core/preprocess';
import { flowBuilderLimits, FlowParser, flowTables } from '@mermaid-js/shared/parser/flow';
import type { FlowDocItem, FlowParserDialect, FlowShapeData } from '@mermaid-js/shared/parser/flow';
import type {
  FlowDocument,
  FlowEmbedStmt,
  FlowLabelNode,
  FlowNoteStmt,
  FlowOwnStmt,
  FlowStatementNode,
  FlowSubgraph,
} from './ast.ts';
import { detectFlowchart } from './detect.ts';
import { flowSourceView, lex } from './lexer.ts';
import { destructLink, FlowBuilder } from './model.ts';
import type { FlowModel } from './model.ts';
import { T } from './tokens.ts';

export interface FlowParseOptions extends ParseOptions {
  /** Edge cap (core `DEFAULT_LIMITS.maxEdges`, 5,000; v12's `maxEdges` was 500). */
  maxEdges?: number;
  /** Vertex cap (core `DEFAULT_LIMITS.maxNodes`). */
  maxNodes?: number;
  /** Subgraph nesting cap (core `DEFAULT_LIMITS.maxDepth`). */
  maxDepth?: number;
  /** v12 `flowchart.inheritDir`. */
  inheritDir?: boolean;
  /** Features claimed by extension plugins; `callbacks` silences `CALLBACK_IGNORED`. */
  claims?: readonly string[];
}

export type FlowParseResult = ParseResult<FlowModel, FlowDocument>;

const TABLES = /* @__PURE__ */ flowTables(T, {
  keywords: [T.Subgraph],
  separators: [],
  starts: [T.Embed, T.Note],
  expected: [
    ['`:` and the text of the note, or a line break', [T.NoteText]],
    ['`end note`', [T.NoteEnd]],
    ['`{` at the end of the line', [T.EmbedOpen]],
    ['`}` on its own line, closing the block', [T.EmbedEnd]],
  ],
  names: {
    separator: 'a line break or `;`',
    header: '`graph` or `flowchart`',
    statement: 'a statement such as `style`, `classDef`, `class`, `click` or `subgraph`',
    data: 'shape data',
  },
  hints: {},
  linkHint: 'links are written like `-->`, `---`, `-.->`, `==>` or `~~~`',
});
const { LINE_END } = TABLES;
const SUBGRAPH_TITLE = [T.SQS, ...LINE_END];
const SPACE = [T.Space];
const SQS_ONLY = [T.SQS];
const EMBED_END = [T.EmbedEnd];

/**
 * What the parser reads past besides spaces: comments, directives and the `click` keyword
 * (jison has no token for it, so `click` heads no statement: the node id after it does). The
 * completion facet reads a statement's head past the same kinds.
 */
export const READ_PAST = TABLES.READ_PAST;

/** What the flow family's parser needs of flowchart. */
const DIALECT: FlowParserDialect<FlowBuilder, FlowParseOptions> = {
  kinds: T,
  tables: TABLES,
  view: (src, pre) =>
    flowSourceView(
      src,
      pre.bodyStart,
      pre.directives.map((d) => d.range)
    ),
  lex,
  builder: (options, diagnostics) =>
    new FlowBuilder({
      ...flowBuilderLimits(options),
      error: (code, message, range) => {
        diagnostics.error(code, message, range);
      },
      warn: (code, message, range) => {
        diagnostics.warning(code, message, range);
      },
    }),
  destructLink,
  // v12 12.3.0's `node shapeData spaceList` (D621) and 12.4.0's `node SPACE shapeData`
  // (mermaid-js/mermaid#8591); swimlane-beta shares them.
  dataBlanks: true,
};

interface Frame {
  id: FlowLabelNode | undefined;
  title: FlowLabelNode | undefined;
  list: FlowDocItem[];
  collect: boolean;
  start: number;
  opener: Range;
  span: ReturnType<ParseState['beginStatement']>;
  children: FlowStatementNode[];
  outer: FlowStatementNode[];
}

/** Parse a flowchart. Never throws: problems are error diagnostics. */
export function parseFlowchart(src: string, options: FlowParseOptions = {}): FlowParseResult {
  return new FlowchartParser(src, options).parse();
}

/** One parse: flowchart's own rules. */
class FlowchartParser extends FlowParser<FlowBuilder, FlowParseOptions, FlowOwnStmt, Frame> {
  constructor(src: string, options: FlowParseOptions) {
    super(src, options, DIALECT);
  }

  parse(): FlowParseResult {
    const { st, db } = this;
    this.header('a flowchart starts with `flowchart` or `graph` and a direction');
    this.document();
    db.finish();
    const warnings = st.diagnostics.list.filter((d) => d.severity === 'warning');
    const result = this.result(db.model(warnings));
    const title = this.pre.frontMatter?.title;
    if (title) result.model.title = title;
    if (detectFlowchart(this.src, this.pre) === 'swimlane') result.model.swimlane = true;
    if (db.embeds.length > 0) result.embeds = db.embeds;
    result.edgeCount = result.model.edges.length;
    return result;
  }

  // With no opening parenthesis the lexer emits the name up to EOF, then an empty name.
  protected override fail(want: readonly number[], hint?: string): never {
    if (this.kind() === T.CallbackName && this.kind(this.i - 1) === T.CallbackName) {
      const start = this.start(this.i - 1);
      this.st.diagnostics.error('UNEXPECTED', 'Expected (', {
        start,
        end: start + this.src.slice(start).search(/[\s;]|$/),
      });
      throw STOP;
    }
    super.fail(want, hint);
  }

  /** `end` takes the blanks and line breaks after it: its range is the word. */
  protected override tokEnd(j: number): number {
    if (this.kind(j) === T.End) return this.start(j) + 3;
    return super.tokEnd(j);
  }

  /** Shape data: a block that is no map, or does not parse, gives the node no data. */
  protected shapeData(): FlowShapeData {
    const block = this.dataBlock();
    const { whole } = block;
    const result = this.readData(block, block.opener.start + 1);
    this.reportData(result.diagnostics, block.inPlace, whole);
    if (result.diagnostics.some((d) => d.severity === 'error'))
      return { value: null, range: whole };
    const value = result.value;
    return { value: isYamlMap(value) ? value : null, range: whole };
  }

  protected override ownStatement(t: number, out: FlowStatementNode[]): FlowDocItem | undefined {
    if (t === T.Note) return this.noteStatement(out);
    return t === T.Embed ? this.embedStatement(out) : undefined;
  }

  // ---- notes ----------------------------------------------------------------------------

  /** `note right of A: text`, or `note right of A`, its lines and `end note`. */
  private noteStatement(out: FlowStatementNode[]): FlowDocItem {
    const { db, st } = this;
    const from = this.i;
    this.hint = 'write it as `note right of <id>: text`, or end its lines with `end note`';
    const side = this.raw().split(/\s+/)[1]!.toLowerCase() as Side;
    this.open('note', '`end note`');
    const target = this.raw(this.expect(T.NodeString));
    const targetRange = this.range(this.i - 1);
    st.symbol(target, 'node', targetRange, 'ref');
    const raw = this.raw(this.expect(T.NoteText));
    const oneLine = raw.startsWith(':');
    if (!oneLine) this.expect(T.NoteEnd);
    const text = oneLine ? raw.slice(1) : raw;
    this.opens.pop();
    const range = this.span(from);
    const id = this.ids.statement('note');
    st.statement('note', range);
    db.addNote(id, target, side, text, targetRange);
    out.push({ id, type: 'Note', range, target, targetRange, side, text } satisfies FlowNoteStmt);
    this.separator();
    return [];
  }

  // ---- embedded blocks ----------------------------------------------------------------

  /**
   * `mermaid id["Title"] {` body `}` (ADR-15): a vertex with the block's id, and the block in
   * the parse result. The body is one token; the host never reads it.
   */
  private embedStatement(out: FlowStatementNode[]): FlowDocItem {
    const { db, st } = this;
    const from = this.i;
    this.hint = 'write it as `mermaid <id>["Title"] {`, then the diagram, then `}` on its own line';
    this.i++;
    this.expect(T.Space);
    const [name, nameRange] = this.idString();
    this.nodeSymbol(name, nameRange);
    let title: FlowLabelNode | undefined;
    this.tested(SQS_ONLY);
    if (this.kind() === T.SQS) {
      this.open('block title', '`]`');
      title = this.text();
      this.closer(T.SQE);
    }
    this.tested(SPACE);
    while (this.kind() === T.Space) this.i++;
    const opener = this.range(from, this.i);
    this.expect(T.EmbedOpen);
    const body = this.expect(T.EmbedBody);
    const bodyRange = { start: this.start(body), end: this.end(body) };
    this.tested(EMBED_END);
    if (this.kind() !== T.EmbedEnd) {
      st.diagnostics.error(
        'UNCLOSED',
        `Unclosed block: the \`mermaid ${name}\` block has no closing \`}\`. Add \`}\` on its own line to close it.`,
        opener,
        eofNote(this.src)
      );
      throw STOP;
    }
    this.i++;
    const label = title && { text: title.text, type: title.type };
    db.addVertex(name, this.nodeAst(name), nameRange, {
      type: 'embed',
      label: label ?? { text: '', type: 'text' },
    });
    const text = title ? (db.vertices.get(name)?.text ?? '') : undefined;
    db.addEmbed(
      {
        id: name,
        ...(text ? { title: text } : {}),
        text: this.src.slice(bodyRange.start, bodyRange.end),
        offset: bodyRange.start,
      },
      nameRange
    );
    const r = this.span(from);
    st.statement('embed', r);
    const stmt: FlowEmbedStmt = {
      // The block is a mention of its node (D69), as state's is: `n:<id>`, or `@2` after one.
      id: this.nodeMention(name),
      type: 'Embed',
      range: r,
      name,
      nameRange,
      bodyRange,
    };
    if (title) stmt.title = title;
    out.push(stmt);
    this.separator();
    return [name];
  }

  // ---- subgraphs ----------------------------------------------------------------------

  protected block(t: number): boolean {
    if (t !== T.Subgraph) return false;
    this.hint = 'write a subgraph as `subgraph id`, or `subgraph id [title]`, on its own line';
    this.subgraphHeader();
    return true;
  }

  private subgraphHeader(): void {
    const from = this.i;
    const opener = this.range(from);
    this.i++;
    let id: FlowLabelNode | undefined;
    let title: FlowLabelNode | undefined;
    // A header error still opens the subgraph, so its `end` closes it (R-PARSE-4: one error,
    // one diagnostic) and the body stays inside it.
    let failed = false;
    try {
      this.tested(TABLES.BLOCK_HEADER);
      const t = this.kind();
      if (t === Kind.Newline || t === T.Semi || t === T.Eof) {
        this.i++;
      } else {
        this.expect(T.Space, ...LINE_END);
        id = this.textNoTags();
        title = id;
        this.tested(SUBGRAPH_TITLE);
        if (this.kind() === T.SQS) {
          this.open('subgraph title', '`]`');
          title = this.text();
          this.closer(T.SQE);
        }
        this.tested(LINE_END);
        const k = this.kind();
        if (k !== Kind.Newline && k !== T.Semi && k !== T.Eof) this.fail([...LINE_END, T.SQS]);
        this.i++;
      }
    } catch (e) {
      if (e !== STOP) throw e;
      failed = true;
    }
    const { frames, maxDepth } = this;
    const start = this.start(from);
    const frame: Frame = {
      id,
      title,
      list: this.list,
      collect: this.collect,
      start,
      opener,
      span: this.st.beginStatement('subgraph', start),
      children: [],
      outer: this.body,
    };
    frames.push(frame);
    this.list = [];
    this.collect = true;
    this.body = frame.children;
    if (frames.length === maxDepth + 1) {
      this.st.diagnostics.error(
        LIMIT_CODES.maxDepth,
        `Subgraphs are nested ${frames.length} deep here, over the limit of ${maxDepth}. The limit is set by the page or app that renders the diagram.`,
        opener
      );
    }
    if (failed) throw STOP;
  }

  private closeSubgraph(frame: Frame, end: number): void {
    const { db, st, ids } = this;
    // Each opening gets its own AST id (`s:A`, then `s:A@2`); the model keeps the first.
    let opening: AstId | undefined;
    const sgId = db.addSubGraph(
      frame.id,
      this.list,
      frame.title,
      (name) => (opening = ids.subgraph(name))
    );
    if (frame.id) {
      const named = frame.id === frame.title && /\s/.test(frame.title.text) ? undefined : frame.id;
      if (named) {
        const written = this.src.slice(named.range.start, named.range.end);
        const start = named.range.start + (written.length - written.trimStart().length);
        st.symbol(sgId, 'subgraph', { start, end: start + written.trim().length }, 'def');
      }
    }
    st.endStatement(frame.span, end);
    const sg = db.subgraph(sgId);
    const node: FlowSubgraph = {
      id: opening ?? sg?.ast ?? ids.subgraph(sgId),
      type: 'Subgraph',
      range: { start: frame.start, end },
      name: sgId,
      children: frame.children,
    };
    if (frame.title) node.title = frame.title;
    frame.outer.push(node);
    this.body = frame.outer;
    this.list = frame.list;
    this.collect = frame.collect;
    if (this.collect) this.list.push(sgId);
  }

  protected closeOpenBlocks(): void {
    const { frames, st, src } = this;
    while (frames.length > 0) {
      const frame = frames[frames.length - 1] as Frame;
      st.diagnostics.error(
        'UNCLOSED_SUBGRAPH',
        'Unclosed subgraph: this subgraph has no `end`. Add `end` to close it.',
        frame.opener,
        eofNote(src)
      );
      frames.pop();
      this.closeSubgraph(frame, src.length);
    }
  }

  /** `end`: closes the innermost subgraph. */
  protected closeEnd(): void {
    const frame = this.frames.pop();
    if (frame !== undefined) {
      this.i++;
      this.closeSubgraph(frame, this.tokEnd(this.i - 1));
      return;
    }
    const at = this.start(this.i);
    this.st.diagnostics.error(
      'UNEXPECTED_END',
      'Unexpected `end`: there is no open subgraph to close. Remove it, or add a `subgraph` above.',
      { start: at, end: at + 3 }
    );
    this.i++;
  }
}
