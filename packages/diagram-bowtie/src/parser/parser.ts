import { Kind, ParseState, Probe, kindSet, tokenText } from '@mermaid-js/core/parser-kit';
import type { ParseOptions, ParseResult, Range, TokenStream } from '@mermaid-js/core/parser-kit';
import { checkLimit, DEFAULT_LIMITS } from '@mermaid-js/core/limits';
import { preprocess } from '@mermaid-js/core/preprocess';
import type { BowtieModel, BowtieNode, BowtieNodeKind, BowtiePath } from '../model.ts';
import type { BowtieDocument, BowtieReference } from './ast.ts';
import { lexBowtie } from './lexer.ts';
import { STATEMENT_KINDS, T } from './tokens.ts';
import { validateBowtie } from './validate.ts';

export interface BowtieParseOptions extends ParseOptions {
  readonly maxNodes?: number;
  readonly maxEdges?: number;
  readonly maxSourceLength?: number;
}

export type BowtieParseResult = ParseResult<BowtieModel, BowtieDocument>;

const TRIVIA = kindSet(Kind.Space, Kind.Comment, Kind.Directive);
const NODE_TYPE: Readonly<Record<number, BowtieNodeKind>> = {
  [T.Hazard]: 'hazard',
  [T.TopEvent]: 'topEvent',
  [T.Threat]: 'threat',
  [T.PreventiveBarrier]: 'preventiveBarrier',
  [T.MitigativeBarrier]: 'mitigativeBarrier',
  [T.Consequence]: 'consequence',
};
const LABEL_LIMIT = 2_000;

/** JSON quotes enclose every node label; a sole backtick pair marks its markdown form. */
function quotedLabel(label: string): Pick<BowtieNode, 'label' | 'markdown'> {
  return /^`[^`]*`$/.test(label) ? { label: label.slice(1, -1), markdown: true } : { label };
}

/** No database or module state: all source, symbols and diagnostics belong to this call. */
export function parseBowtie(src: string, options: BowtieParseOptions = {}): BowtieParseResult {
  return new BowtieParser(src, options).parse();
}

class BowtieParser {
  private readonly state = new ParseState();
  private readonly pre;
  private readonly tokens: TokenStream;
  private readonly probe: Probe | undefined;
  private readonly probeTarget: number;
  private readonly ast: BowtieDocument;
  private readonly nodes: BowtieNode[] = [];
  private readonly paths: BowtiePath[] = [];
  private readonly definitions = new Map<string, Range>();
  private readonly invalidDeclarations = new Set<string>();
  private index = 0;
  private title: string | undefined;
  private titleMarkdown = false;
  private accTitle = '';
  private accDescr = '';
  private edges = 0;
  private hasHeader = false;

  constructor(
    private readonly src: string,
    private readonly options: BowtieParseOptions
  ) {
    this.pre = options.preprocessed ?? preprocess(src);
    const overLimit = src.length > (options.maxSourceLength ?? DEFAULT_LIMITS.maxSourceLength);
    this.tokens = lexBowtie(
      src,
      overLimit ? src.length : this.pre.bodyStart,
      this.pre.directives.map((directive) => directive.range)
    );
    this.ast = {
      id: 'bowtie',
      type: 'Document',
      range: { start: 0, end: src.length },
      children: [],
    };
    this.title = this.pre.frontMatter?.title;
    this.probe =
      options.probe === undefined ? undefined : new Probe(src, options.probe, kindSet(T.Arrow));
    this.probeTarget = this.probe?.targetIn(this.tokens, this.pre.bodyStart, TRIVIA) ?? -1;
    this.probe?.trivia(this.tokens);
    if (this.probe && this.probe.offset < this.pre.bodyStart) this.probe.outside('frontMatter');
    this.state.diagnostics.list.push(...this.pre.diagnostics);
    if (overLimit) {
      this.state.diagnostics.error(
        'SOURCE_LIMIT',
        'The diagram text exceeds the source limit.',
        this.ast.range
      );
    }
    this.skipTrivia();
  }

  parse(): BowtieParseResult {
    if (!this.state.diagnostics.hasErrors) this.header();
    while (this.kind() !== Kind.EOF) {
      if (this.kind() === Kind.Newline) this.advance();
      else {
        this.statement();
        this.lineEnd();
      }
    }
    if (this.hasHeader && /[\r\n][\t ]*$/.test(this.src)) this.expect(STATEMENT_KINDS);
    const model: BowtieModel = {
      ...(this.title === undefined ? {} : { title: this.title }),
      ...(this.titleMarkdown ? { titleMarkdown: true } : {}),
      accTitle: this.accTitle,
      accDescr: this.accDescr,
      nodes: this.nodes,
      paths: this.paths,
    };
    if (this.hasHeader) {
      validateBowtie(
        model,
        this.ast,
        this.state.diagnostics,
        !this.state.diagnostics.hasErrors,
        this.invalidDeclarations
      );
    }
    const result = this.state.result(model, this.ast, this.tokens, this.options, this.probe);
    result.edgeCount = this.edges;
    result.diagnostics.sort((a, b) => a.range.start - b.range.start);
    return result;
  }

  private kind(): number {
    return this.tokens.kind[this.index] ?? Kind.EOF;
  }
  private range(): Range {
    return {
      start: this.tokens.start[this.index] ?? this.src.length,
      end: this.tokens.end[this.index] ?? this.src.length,
    };
  }
  private raw(): string {
    return tokenText(this.tokens, this.index);
  }
  private skipTrivia(): void {
    while (TRIVIA[this.kind()] === 1) this.index++;
  }
  private advance(): void {
    if (this.kind() !== Kind.EOF) this.index++;
    this.skipTrivia();
  }
  private expect(kinds: readonly number[]): void {
    if (this.index === this.probeTarget) this.probe?.tested(kinds, this.range().start);
  }
  private error(message: string): void {
    this.state.diagnostics.error('BOWTIE_SYNTAX', message, this.range());
    this.probe?.freeze();
  }
  private recover(): void {
    while (this.kind() !== Kind.Newline && this.kind() !== Kind.EOF) this.advance();
  }
  private lineEnd(): void {
    if (this.kind() === Kind.Newline || this.kind() === Kind.EOF) return;
    this.error(
      'Put each Bowtie statement on its own line. Attributes are not supported in this first release.'
    );
    this.recover();
  }

  private header(): void {
    while (this.kind() === Kind.Newline) this.advance();
    this.expect([T.Header]);
    if (this.kind() !== T.Header) {
      this.error('Start the diagram with bowtie-beta on its own line.');
      this.recover();
      return;
    }
    const range = this.range();
    this.hasHeader = true;
    this.ast.children.push({ id: 'bowtie-header', type: 'Header', range });
    this.state.statement('header', range);
    this.advance();
    this.lineEnd();
  }

  private statement(): void {
    this.expect(STATEMENT_KINDS);
    const kind = this.kind();
    const nodeKind = NODE_TYPE[kind];
    if (nodeKind) this.node(nodeKind);
    else if (kind === T.ThreatPath || kind === T.ConsequencePath) this.path();
    else if (kind === T.Title || kind === T.AccTitle || kind === T.AccDescr) this.text();
    else {
      this.error('Expected a typed declaration, an ordered path, title, accTitle: or accDescr.');
      this.recover();
    }
  }

  private identifier(): BowtieReference | undefined {
    this.expect([T.Id]);
    if (
      this.kind() !== T.Id ||
      !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(this.raw()) ||
      ['title', 'accTitle', 'accDescr'].includes(this.raw())
    ) {
      this.error(
        'Use an identifier of at most 64 letters, digits, underscores or hyphens, starting with a letter.'
      );
      this.recover();
      return undefined;
    }
    const ref = { name: this.raw(), range: this.range() };
    this.advance();
    return ref;
  }

  private label(): Pick<BowtieNode, 'label' | 'markdown'> | undefined {
    this.expect([T.String]);
    if (this.kind() !== T.String) {
      this.error('Give the declaration a label in double quotes.');
      this.recover();
      return undefined;
    }
    const value = this.decode(this.raw());
    const label = value === undefined ? undefined : quotedLabel(value);
    if (label && label.label.trim().length === 0) {
      this.error('Give the declaration a nonempty label after its markdown markers.');
      this.advance();
      return undefined;
    }
    this.advance();
    return label;
  }

  private decode(raw: string, allowEmpty = false): string | undefined {
    try {
      const value: unknown = raw.startsWith('"') ? JSON.parse(raw) : raw;
      if (
        typeof value === 'string' &&
        (allowEmpty || value.trim().length > 0) &&
        value.length <= LABEL_LIMIT
      )
        return value;
    } catch {
      /* Report the original source range below. */
    }
    this.error(
      `Use a nonempty label of at most ${LABEL_LIMIT} characters, with valid JSON escapes inside quotes.`
    );
    return undefined;
  }

  private node(kind: BowtieNodeKind): void {
    const start = this.range().start;
    this.advance();
    const ref = this.identifier();
    if (!ref) return;
    const end = this.range().end;
    const label = this.label();
    if (label === undefined) {
      this.invalidDeclarations.add(ref.name);
      return;
    }
    const previous = this.definitions.get(ref.name);
    if (previous) {
      this.state.diagnostics.error(
        'BOWTIE_DUPLICATE_ID',
        `The identifier ${ref.name} is already declared.`,
        ref.range,
        {
          related: [{ message: 'The first declaration is here.', range: previous }],
        }
      );
      return;
    }
    this.definitions.set(ref.name, ref.range);
    const ast = this.state.ids.node(ref.name);
    const range = { start, end };
    this.nodes.push({ id: ref.name, kind, ...label, ast });
    this.ast.children.push({ id: ast, type: 'Node', range, name: ref.name, kind });
    this.state.symbol(ref.name, 'node', ref.range, 'def');
    this.state.statement('declaration', range);
    checkLimit(
      this.state.diagnostics,
      'maxNodes',
      this.nodes.length,
      this.options.maxNodes,
      'declarations',
      range
    );
  }

  private path(): void {
    const start = this.range().start;
    const kind = this.kind() === T.ThreatPath ? 'threatPath' : 'consequencePath';
    this.advance();
    const first = this.identifier();
    if (!first) return;
    const references = [first];
    while (this.kind() === T.Arrow) {
      this.advance();
      const next = this.identifier();
      if (!next) return;
      references.push(next);
      this.edges++;
      checkLimit(
        this.state.diagnostics,
        'maxEdges',
        this.edges,
        this.options.maxEdges,
        'path links',
        next.range
      );
    }
    this.expect([T.Arrow]);
    if (references.length < 2) {
      this.error('A path needs at least two declared identifiers joined by -->.');
      return;
    }
    const last = references[references.length - 1];
    if (!last) return;
    const range = { start, end: last.range.end };
    const ast = this.state.ids.edge(first.name, last.name);
    this.paths.push({ kind, nodes: references.map((ref) => ref.name), ast });
    this.ast.children.push({ id: ast, type: 'Path', range, kind, references });
    this.state.statement('path', range);
    for (const ref of references) this.state.symbol(ref.name, 'node', ref.range, 'ref');
  }

  private setTitle(value: string, quoted: boolean): void {
    const label = quoted ? quotedLabel(value) : { label: value };
    this.title = label.label;
    this.titleMarkdown = label.markdown ?? false;
  }

  private text(): void {
    const kind = this.kind();
    const range = this.range();
    const raw = this.raw();
    const block = kind === T.AccDescr && /^accDescr[\t ]*\{/.test(raw);
    const body = block
      ? raw.slice(raw.indexOf('{') + 1, -1)
      : raw.replace(/^(?:title|accTitle[\t ]*:|accDescr[\t ]*:)/, '');
    const value = block ? body.trim() : this.decode(body.trim(), true);
    if (value !== undefined) {
      let type: 'Title' | 'AccTitle' | 'AccDescr' = 'AccDescr';
      if (kind === T.Title) type = 'Title';
      else if (kind === T.AccTitle) type = 'AccTitle';
      if (type === 'Title') this.setTitle(value, body.trim().startsWith('"'));
      else if (type === 'AccTitle') this.accTitle = value;
      else this.accDescr = value;
      this.ast.children.push({ id: this.state.ids.statement(type), type, range });
      this.state.statement(type, range);
    }
    if (this.index === this.probeTarget) this.probe?.outside('text');
    this.advance();
  }
}
