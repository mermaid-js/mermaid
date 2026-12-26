/**
 * Flowchart's note syntax (D966): `note right of A: text`, or `note right of A`, the lines after
 * it and `end note`, as in state diagrams. Only a text with a note loads it (R-PERF-1).
 */
import type { Side } from '@mermaid-js/core/layout';
import { checkLimit } from '@mermaid-js/core/limits';
import {
  COLON,
  isBlank,
  isSpace,
  lineEnd,
  newlineAt,
  scanWhile,
  SEMI,
  type Range,
} from '@mermaid-js/core/parser-kit';
import { flowTables, shapeDataLabel } from '@mermaid-js/shared/parser/flow';
import type { FlowDocItem } from '@mermaid-js/shared/parser/flow';
import type { FlowNoteStmt, FlowStatementNode } from './ast.ts';
import type { FlowchartLexer, lex } from './lexer.ts';
import type { FlowNote } from './model.ts';
import type {
  DIALECT,
  FlowchartParser,
  FlowParseResult,
  parseFlowchart,
  TABLE_DIALECT,
} from './parser.ts';

const RE_NOTE = /note[^\S\n\r]+(?:left|right|top|bottom)[^\S\n\r]+of(?=\s|$)/iy;
const RE_NOTE_END = /^[^\S\n\r]*(end[^\S\n\r]+note)(?=[^\S\n\r]*(?:;|$))/gim;

const LOWER_N = 0x6e;

type Kinds = (typeof DIALECT)['kinds'];

function notesLexer(Lexer: typeof FlowchartLexer, T: Kinds) {
  return class extends Lexer {
    protected override initial(c: number): boolean {
      return ((c | 0x20) === LOWER_N && this.note()) || super.initial(c);
    }

    /**
     * Only the whole `note <side> of` at the start of a statement opens a note: v12 rejects it,
     * so a node called `note` stays a node.
     */
    private note(): boolean {
      const { text } = this;
      const e = this.reAt(RE_NOTE, this.p);
      if (e < 0 || !this.atStatement()) return false;
      this.emit(T.Note, this.p, e);
      const id = scanWhile(text, e, isBlank);
      const to = scanWhile(text, id, (c) => !isSpace(c) && c !== COLON && c !== SEMI);
      if (to === id) {
        this.p = id;
        return true;
      }
      this.emit(T.NodeString, id, to);
      const colon = scanWhile(text, to, isBlank);
      const hasColon = text.charCodeAt(colon) === COLON;
      const at = hasColon ? scanWhile(text, colon + 1, isBlank) : colon;
      if (at === text.length || newlineAt(text, at)) this.noteLines(at);
      else if (hasColon) this.emit(T.NoteText, colon, lineEnd(text, at));
      return true;
    }

    /** The lines of a note from the line break at `s` as one token, then its `end note`. */
    private noteLines(s: number): void {
      RE_NOTE_END.lastIndex = s;
      const end = RE_NOTE_END.exec(this.text);
      if (!end) return this.emit(T.NoteText, s, this.len, this.n);
      this.emit(T.NoteText, s, end.index);
      const e = RE_NOTE_END.lastIndex;
      this.emit(T.NoteEnd, e - end[1]!.length, e);
      this.p = scanWhile(this.text, e, isBlank);
    }
  };
}

function notesParser(Parser: typeof FlowchartParser, T: Kinds) {
  return class extends Parser {
    private readonly notes: { note: FlowNote; at: Range }[] = [];

    override parse(): FlowParseResult {
      const result = super.parse();
      result.model.notes = this.notes.filter((n) => this.isDefined(n.note)).map((n) => n.note);
      return result;
    }

    protected override document(): void {
      super.document();
      for (const { note, at } of this.notes)
        if (!this.isDefined(note))
          this.st.diagnostics.warning(
            'NOTE_UNKNOWN_NODE',
            `Note on unknown node "${note.target}": it is not drawn. Define the node, or check its id for a typo.`,
            at
          );
    }

    /** Whether the target of a note is a node or a subgraph of the flowchart. */
    private isDefined({ target }: FlowNote): boolean {
      const { vertices, subgraphs } = this.db;
      return vertices.has(target) || subgraphs.some((s) => s.id === target);
    }

    protected override ownStatement(t: number, out: FlowStatementNode[]): FlowDocItem | undefined {
      return t === T.Note ? this.noteStatement(out) : super.ownStatement(t, out);
    }

    private noteStatement(out: FlowStatementNode[]): FlowDocItem {
      const { st } = this;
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
      this.addNote({ ast: id, target, side, ...labelOf(text) }, targetRange);
      out.push({ id, type: 'Note', range, target, targetRange, side, text } satisfies FlowNoteStmt);
      this.separator();
      return [];
    }

    /** Keeps `note`; its target, named at `at`, may be defined later. */
    private addNote(note: FlowNote, at: Range): void {
      this.notes.push({ note, at });
      const { maxNodes } = this.options;
      checkLimit(this.st.diagnostics, 'maxNodes', this.notes.length, maxNodes, 'notes', at);
    }
  };
}

/** The label a note's text gives: a text in quotes may be markdown, as a node's. */
function labelOf(text: string): Pick<FlowNote, 'text' | 'labelType'> {
  const written = text.trim();
  const quoted = /^"([^"]*)"$/.exec(written)?.[1];
  return quoted === undefined
    ? { text: written, labelType: 'text' }
    : shapeDataLabel(quoted, undefined);
}

/**
 * Flowchart's `lex` and `parseFlowchart` with notes. It takes what it extends as arguments: an
 * import would split the chunk that every flowchart loads in two (R-PERF-1).
 */
export function notesSyntax(
  Lexer: typeof FlowchartLexer,
  Parser: typeof FlowchartParser,
  dialect: typeof DIALECT,
  tables: typeof TABLE_DIALECT
): { lex: typeof lex; parse: typeof parseFlowchart } {
  const T = dialect.kinds;
  const NotesLexer = notesLexer(Lexer, T);
  const NotesParser = notesParser(Parser, T);
  const lexNotes: typeof lex = (src, from, view, graphKeyword = true, probe) =>
    new NotesLexer(src, from, view, graphKeyword).run(probe);
  const notesDialect = {
    ...dialect,
    lex: lexNotes,
    tables: flowTables(T, {
      ...tables,
      starts: [...tables.starts, T.Note],
      expected: [
        ['`:` and the text of the note, or a line break', [T.NoteText]],
        ['`end note`', [T.NoteEnd]],
        ...tables.expected,
      ],
    }),
  };
  return {
    lex: lexNotes,
    parse: (src, options = {}) => new NotesParser(src, options, notesDialect).parse(),
  };
}
