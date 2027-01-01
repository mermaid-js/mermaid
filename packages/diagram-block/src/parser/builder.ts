/**
 * The block model as v12's DB (`blockDB.ts`) built it, statement by statement in source order,
 * with D442's, D443's and D445's fixes: the parser reads the syntax and hands each statement
 * here. Block lookups go through one map, so building is linear (pitfall 11).
 */
import { checkLimit } from '@mermaid-js/core/limits';
import type { Diagnostic, ParseState, Range } from '@mermaid-js/core/parser-kit';
import * as codes from '../codes.ts';
import type { Block, BlockEdge, BlockModel, BlockType } from '../model.ts';
import type { BlockTarget } from './ast.ts';
import {
  ALSO_HERE,
  SIZE_INVALID_MESSAGE,
  styledHere,
  styleUnknownMessage,
  truncatedMessage,
} from './messages.ts';
import { classStyles, decodeLink } from './text.ts';

/** D445's caps (the reference implementation's limits). */
export const MAX_SPAN = 1_000;
export const MAX_SPACE_CELLS = 100_000;

/** A model block while the tree is built: the same fields, writable. */
export type OpenBlock = { -readonly [K in keyof Block]: Block[K] } & {
  classes: string[];
  styles: string[];
  children: OpenBlock[];
};

/** What the builder reads from a parsed block node (implemented directly by `NodeParts`). */
export interface BlockInput {
  readonly name: string;
  readonly start: number;
  readonly end: number;
  readonly label: string | undefined;
  readonly markdown: true | undefined;
  readonly directions: string[] | undefined;
}

/** What the builder reads from a parsed edge link (implemented directly by `LinkParts`). */
export interface EdgeLinkInput {
  readonly link: string;
  readonly label: string | undefined;
  readonly markdown: true | undefined;
  readonly start: number;
  readonly end: number;
}

/** One `style` statement, applied after every statement (D443). */
interface PendingStyle {
  targets: BlockTarget[];
  styles: string;
}

export interface BuilderLimits {
  maxNodes: number;
  maxEdges: number;
}

function trimDirections(dirs: readonly string[]): string[] {
  const out = new Array<string>(dirs.length);
  for (let i = 0; i < dirs.length; i++) out[i] = dirs[i]!.trim();
  return out;
}

export class ModelBuilder {
  /** The top-level blocks. */
  readonly top: OpenBlock[] = [];
  private readonly byId = new Map<string, OpenBlock>();
  /** Classes named for ids not declared yet (D442). */
  private readonly pendingClasses = new Map<string, string[]>();
  private readonly classDefs = new Map<
    string,
    { id: string; styles: string[]; textStyles: string[] }
  >();
  private readonly styles: PendingStyle[] = [];
  private readonly edges: BlockEdge[] = [];
  /** D445 occurrences, each code reported once. */
  private readonly sizeInvalid: Range[] = [];
  private readonly truncated: Range[] = [];
  private columns = -1;
  /** The last `accTitle` and `accDescr` texts. */
  accTitle = '';
  accDescr = '';
  private generated = 0;
  private nextColor = 0;
  private nodes = 0;

  constructor(
    private readonly st: ParseState,
    private readonly limits: BuilderLimits,
    private readonly trimEnd?: (start: number, end: number) => number
  ) {}

  get(id: string): OpenBlock | undefined {
    return this.byId.get(id);
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }

  /** The next generated id, `id-<n>` from 1 in source order (R-ARCH-6). */
  nextId(): string {
    return `id-${++this.generated}`;
  }

  /** A span as D445 reads it: `:0` is 1, over {@link MAX_SPAN} is the cap. */
  span(value: number, start: number, end: number): number {
    if (value === 0) {
      this.sizeInvalid.push({ start, end });
      return 1;
    }
    if (value > MAX_SPAN) {
      this.truncated.push({ start, end });
      return MAX_SPAN;
    }
    return value;
  }

  /** Merge a later mention into an existing block. */
  mergeMention(existing: OpenBlock, type: BlockType, input: BlockInput): void {
    const label = input.label === undefined || input.label === '' ? input.name : input.label;
    this.merge(existing, type, label, input.markdown);
  }

  /** Create a new block from its first mention. */
  createMention(
    ast: string,
    type: BlockType,
    input: BlockInput,
    span: number | undefined,
    into: OpenBlock[]
  ): OpenBlock {
    const label = input.label === undefined || input.label === '' ? input.name : input.label;
    const block: OpenBlock = {
      ast,
      id: input.name,
      type,
      label,
      span: span ?? 1,
      classes: this.takeClasses(input.name),
      styles: [],
      children: [],
    };
    if (input.directions) block.directions = trimDirections(input.directions);
    if (input.markdown) block.markdown = true;
    return this.register(block, into, input.start, input.end);
  }

  /** Make an existing block a composite (D442); children append to the ones it has. */
  mergeComposite(existing: OpenBlock, input: BlockInput): OpenBlock {
    this.merge(existing, 'composite', input.label ?? '', input.markdown);
    existing.colorIndex ??= this.nextColor++;
    return existing;
  }

  /** Create a new composite block from its header. */
  createComposite(
    ast: string,
    input: BlockInput,
    span: number | undefined,
    into: OpenBlock[]
  ): OpenBlock {
    const block: OpenBlock = {
      ast,
      id: input.name,
      type: 'composite',
      label: input.label ?? '',
      span: span ?? 1,
      classes: this.takeClasses(input.name),
      styles: [],
      children: [],
      colorIndex: this.nextColor++,
    };
    if (input.directions) block.directions = trimDirections(input.directions);
    if (input.markdown) block.markdown = true;
    return this.register(block, into, input.start, input.end);
  }

  /** An anonymous `block … end` with a generated id. */
  anonymous(ast: string, id: string, into: OpenBlock[], start: number, end: number): OpenBlock {
    const block: OpenBlock = {
      ast,
      id,
      type: 'composite',
      label: '',
      span: 1,
      classes: this.takeClasses(id),
      styles: [],
      children: [],
      colorIndex: this.nextColor++,
      anonymous: true,
    };
    return this.register(block, into, start, end);
  }

  /** `space:n` with a generated id (D445: at most {@link MAX_SPACE_CELLS} cells). */
  space(
    ast: string,
    id: string,
    written: number,
    into: OpenBlock[],
    start: number,
    end: number
  ): void {
    let cells = written;
    if (cells > MAX_SPACE_CELLS) {
      this.truncated.push({ start, end });
      cells = MAX_SPACE_CELLS;
    }
    const block: OpenBlock = {
      ast,
      id,
      type: 'space',
      label: '',
      span: 1,
      classes: this.takeClasses(id),
      styles: [],
      children: [],
      cells,
    };
    this.register(block, into, start, end);
  }

  /**
   * v12's merge into an existing block: a type other than `na`, a label other than the id. The
   * label's markdown mark goes with it (#1401).
   */
  private merge(
    existing: OpenBlock,
    type: BlockType,
    label: string,
    markdown: true | undefined
  ): void {
    if (type !== 'na') existing.type = type;
    if (label === existing.id) return;
    existing.label = label;
    if (markdown) existing.markdown = true;
    else if (existing.markdown) existing.markdown = undefined;
  }

  /** Any classes named before `id` was declared (D442), or a fresh array. */
  private takeClasses(id: string): string[] {
    if (this.pendingClasses.size === 0) return [];
    const pending = this.pendingClasses.get(id);
    if (!pending) return [];
    this.pendingClasses.delete(id);
    return pending;
  }

  /** Insert a new block into its parent list and `byId`, and check `maxNodes`. */
  private register(block: OpenBlock, into: OpenBlock[], start: number, end: number): OpenBlock {
    into.push(block);
    this.byId.set(block.id, block);
    if (++this.nodes > this.limits.maxNodes) {
      checkLimit(this.st.diagnostics, 'maxNodes', this.nodes, this.limits.maxNodes, 'blocks', {
        start,
        end: this.trimEnd ? this.trimEnd(start, end) : end,
      });
    }
    return block;
  }

  /** An edge: v12's id (`<count>-<start>-<end>`) and arrowheads from the (closing) link. */
  edge(ast: string, count: number, start: string, end: string, link: EdgeLinkInput): void {
    const decoded = decodeLink(link.link);
    const item: { -readonly [K in keyof BlockEdge]: BlockEdge[K] } = {
      ast,
      id: `${count}-${start}-${end}`,
      start,
      end,
      label: link.label ?? '',
      arrowTypeStart: decoded.arrowTypeStart,
      arrowTypeEnd: decoded.arrowTypeEnd,
      thickness: decoded.thickness,
      pattern: decoded.pattern,
    };
    if (link.markdown) item.markdown = true;
    this.edges.push(item);
    if (this.edges.length > this.limits.maxEdges) {
      checkLimit(
        this.st.diagnostics,
        'maxEdges',
        this.edges.length,
        this.limits.maxEdges,
        'edges',
        { start: link.start, end: this.trimEnd ? this.trimEnd(link.start, link.end) : link.end }
      );
    }
  }

  /**
   * `columns n` for `block`'s body, or the top level's when `block` is undefined and `top` is
   * set; the last one wins (D445: `columns 0` is auto).
   */
  setColumns(
    written: number,
    start: number,
    end: number,
    block: OpenBlock | undefined,
    top: boolean
  ): void {
    let columns = written;
    if (columns === 0) {
      this.sizeInvalid.push({ start, end });
      columns = -1;
    }
    if (block) block.columns = columns;
    else if (top) this.columns = columns;
  }

  /** v12 `addStyleClass`: a repeat adds to the first. */
  classDef(name: string, css: string): void {
    const read = classStyles(css);
    const def = this.classDefs.get(name);
    if (!def) {
      this.classDefs.set(name, { id: name, styles: read.styles, textStyles: read.textStyles });
    } else {
      def.styles.push(...read.styles);
      def.textStyles.push(...read.textStyles);
    }
  }

  /** Apply `className` to one block id, declared now or later (D442). */
  addClass(name: string, className: string): void {
    const block = this.byId.get(name);
    if (block) block.classes.push(className);
    else {
      const pending = this.pendingClasses.get(name);
      if (pending) pending.push(className);
      else this.pendingClasses.set(name, [className]);
    }
  }

  /** v12 `setCssClass`, on ids declared later too (D442). */
  classes(targets: readonly BlockTarget[], className: string): void {
    for (const target of targets) this.addClass(target.name, className);
  }

  /** A `style` statement, applied after every statement (D443). */
  style(targets: BlockTarget[], styles: string): void {
    this.styles.push({ targets, styles });
  }

  /**
   * After the last statement: every `style` in order, each replacing its blocks' styles with its
   * text split at `,` (v12 `addStyle2Node`), with one `BLOCK_STYLE_UNKNOWN` warning for ids no
   * statement declares; then D445's warnings, one per code.
   */
  finish(): void {
    if (this.styles.length > 0) this.applyStyles();
    if (this.sizeInvalid.length > 0)
      this.warnOnce(codes.BLOCK_SIZE_INVALID, this.sizeInvalid, SIZE_INVALID_MESSAGE);
    if (this.truncated.length > 0)
      this.warnOnce(
        codes.BLOCK_TRUNCATED,
        this.truncated,
        truncatedMessage(MAX_SPAN, MAX_SPACE_CELLS)
      );
  }

  private applyStyles(): void {
    let unknown: BlockTarget[] | undefined;
    let named: Set<string> | undefined;
    for (const { targets, styles } of this.styles) {
      const parsed = styles !== '' ? styles.split(',') : undefined;
      for (const t of targets) {
        const block = this.byId.get(t.name);
        if (!block) {
          (unknown ??= []).push(t);
          (named ??= new Set()).add(t.name);
        } else if (parsed !== undefined) block.styles = parsed;
      }
    }
    if (unknown && unknown.length > 0) {
      const [first, ...rest] = unknown;
      const related = rest.map((t) => ({ message: styledHere(t.name), range: t.range }));
      this.st.diagnostics.warning(
        codes.BLOCK_STYLE_UNKNOWN,
        styleUnknownMessage([...named!]),
        first!.range,
        related.length > 0 ? { related } : undefined
      );
    }
  }

  /** One warning of `code` for every range in `at`: the first, the others related. */
  private warnOnce(code: string, at: readonly Range[], message: string): void {
    const [first, ...rest] = at;
    if (!first) return;
    const related = rest.map((range) => ({ message: ALSO_HERE, range }));
    this.st.diagnostics.warning(code, message, first, related.length > 0 ? { related } : undefined);
  }

  model(warnings: Diagnostic[]): BlockModel {
    return {
      blocks: this.top,
      columns: this.columns,
      edges: this.edges,
      classDefs: [...this.classDefs.values()],
      accTitle: this.accTitle,
      accDescr: this.accDescr,
      warnings,
    };
  }
}
