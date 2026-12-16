/**
 * The ER model (DESIGN §4.2): plain, serialisable data in insertion order, as v12's `ErDB`
 * holds it after a parse, minus v12's rendering fields (`look`, DOM ids, colour indexes).
 *
 * {@link ErBuilder} replays the calls v12's grammar actions made on `ErDB` (`addEntity`,
 * `addAttributes`, `addRelationship`, `setClass`, `addCssStyles`, `addClass`, `addSubGraph`,
 * …), with v12's ordering and lookup rules, so the conformance suite can compare the two.
 */
import { ID_RESERVED, idEscaper } from '@mermaid-js/shared/parser/support';
import { checkLimit } from '@mermaid-js/core/limits';
import type { AstId, Diagnostic, Range } from '@mermaid-js/core/parser-kit';

/** How many of an entity one end of a relationship allows. */
export type ErCardinality = 'zeroOrOne' | 'zeroOrMore' | 'oneOrMore' | 'onlyOne' | 'mdParent';

export type ErDirection = 'TB' | 'BT' | 'LR' | 'RL';

export interface ErAttribute {
  /** `a:<entity>.<name>`, `#2`, `#3`, … for a repeated name (AST id). */
  id: AstId;
  /** As written, with a `?` suffix kept (`string?`) and `~T~` generics unexpanded. */
  type: string;
  name: string;
  /** `PK`, `FK`, `UK` as written (any case), in order. */
  keys: string[];
  /** The `"…"` comment without its quotes; `''` for none. */
  comment: string;
  /** The comment was a markdown string, `"`…`"`: `comment` holds it with its backticks. */
  commentMarkdown?: true;
}

export interface ErEntity {
  /** `n:<name>`: the AST id of the entity's first mention. */
  id: AstId;
  name: string;
  /** The name was a markdown string, `"`…`"`: `name` holds it with its backticks. */
  nameMarkdown?: true;
  /** `A[alias]`: the displayed name; `''` for none. The first alias given wins. */
  alias: string;
  /** The alias was a markdown string, `"`…`"`: `alias` holds it with its backticks. */
  aliasMarkdown?: true;
  /** Attributes from every `{ … }` block of the entity, in source order. */
  attributes: ErAttribute[];
  /** Class names from `:::` and `class`, in order (v12's `cssClasses` without `default`). */
  classes: string[];
  /** `style` declarations, in order. */
  styles: string[];
}

/** One end of a relationship. */
export interface ErEnd {
  name: string;
  /**
   * The name was a subgraph id when the relationship was read (v12 checks only subgraphs
   * already closed); otherwise it names an entity.
   */
  subgraph: boolean;
  /** The cardinality written next to this end. */
  cardinality: ErCardinality;
}

export interface ErRelationship {
  /** `e:<from>><to>`, `#2`, … for parallel relationships (AST id). */
  id: AstId;
  from: ErEnd;
  to: ErEnd;
  /** `--` / `to` (solid line) rather than `..`, `.-`, `-.`, `optionally to` (dashed). */
  identifying: boolean;
  label: string;
  /** The label was a markdown string, `"`…`"`: `label` holds it with its backticks. */
  labelMarkdown?: true;
}

export interface ErSubgraph {
  /** `s:<name>`, `@2` when the same id is opened again (AST id). */
  id: AstId;
  /** The subgraph id. Reopening an id adds a second subgraph, as v12 does. */
  name: string;
  /** `[title]`, else the id; trimmed. */
  title: string;
  /** The title was a markdown string, `"`…`"`: `title` holds it with its backticks. */
  titleMarkdown?: true;
  /**
   * Entities and subgraphs directly inside it, in v12's order, each in at most one subgraph
   * (the first to close takes it).
   */
  members: string[];
  /** The last `direction` inside it; unset for none. */
  direction?: ErDirection;
  classes: string[];
  styles: string[];
}

/** A `classDef`. */
export interface ErClass {
  name: string;
  styles: string[];
  /** Styles that mention `color`, with `fill` read as `bgFill` (v12's label styles). */
  textStyles: string[];
}

export interface ErModel {
  /** Top-level `direction`, default `TB`. */
  direction: ErDirection;
  /** In first-mention order; names that are subgraph ids are left out (v12 draws none). */
  entities: ErEntity[];
  relationships: ErRelationship[];
  /** In the order their `end` was read (inner subgraphs first). */
  subgraphs: ErSubgraph[];
  classes: ErClass[];
  /** The front-matter `title`, drawn above the diagram (D652); absent when there is none. */
  title?: string;
  accTitle: string;
  accDescr: string;
  /** Warning diagnostics of the parse (also in `ParseResult.diagnostics`). */
  warnings: Diagnostic[];
}

/**
 * A label written as a markdown string, `"`…`"` (#1368). v12 dropped the quotes and kept the
 * backticks, so the model holds the label as v12 did and marks it; the layout reads the text
 * between the backticks as markdown.
 */
const RE_MARKDOWN_STRING = /^"`[^`]*`"$/;

/** Whether `token`, as written, is a markdown string (see {@link RE_MARKDOWN_STRING}). */
export const isMarkdownString = (token: string): boolean => RE_MARKDOWN_STRING.test(token);

/** Which of an entity's labels were markdown strings. */
export interface EntityMarks {
  readonly name?: boolean;
  readonly alias?: boolean;
}

/** What one statement contributes to the body of the subgraph around it (v12's `$$`). */
export type ErDocItem = string | { dir: ErDirection };

export interface ErBuilderOptions {
  maxNodes: number;
  maxEdges: number;
  error(code: string, message: string, range: Range): void;
}

/** Percent-encodes what AST ids reserve, plus `.` (it separates entity and attribute). */
const esc = /* @__PURE__ */ idEscaper(`${ID_RESERVED}.`);
export function attributeId(entity: string, name: string, n: number): AstId {
  const id = `a:${esc(entity)}.${esc(name)}`;
  return n === 1 ? id : `${id}#${n}`;
}

/** v12's `ErDB`, as a builder for {@link ErModel}. One per parse. */
export class ErBuilder {
  private readonly entities = new Map<string, ErEntity>();
  private readonly relationships: ErRelationship[] = [];
  private readonly classes = new Map<string, ErClass>();
  private readonly subgraphs: ErSubgraph[] = [];
  /** Subgraph by id: the last one closed with that id. */
  private readonly subgraphById = new Map<string, ErSubgraph>();
  /** Raw members already taken by a closed subgraph. */
  private readonly taken = new Set<string>();
  private direction: ErDirection = 'TB';
  private accTitle = '';
  private accDescr = '';
  private limited = false;

  constructor(private readonly options: ErBuilderOptions) {}

  addEntity(
    name: string,
    id: AstId,
    range: Range,
    alias = '',
    marks: EntityMarks = {}
  ): ErEntity | undefined {
    let e = this.entities.get(name);
    if (!e) {
      if (this.entities.size + 1 > this.options.maxNodes) {
        this.limit('maxNodes', this.entities.size + 1, 'entities', range);
        return undefined;
      }
      e = { id, name, alias, attributes: [], classes: [], styles: [] };
      if (marks.name) e.nameMarkdown = true;
      if (alias && marks.alias) e.aliasMarkdown = true;
      this.entities.set(name, e);
    } else if (!e.alias && alias) {
      e.alias = alias;
      if (marks.alias) e.aliasMarkdown = true;
    }
    return e;
  }

  addAttributes(entity: string, attributes: readonly ErAttribute[]): void {
    this.entities.get(entity)?.attributes.push(...attributes);
  }

  /** The alias entity `name` draws so far, or `''`. */
  aliasOf(name: string): string {
    return this.entities.get(name)?.alias ?? '';
  }

  /** Whether `name` is a closed subgraph's id now (v12 resolves ends at read time). */
  isSubgraph(name: string): boolean {
    return this.subgraphById.has(name);
  }

  addRelationship(rel: ErRelationship, range: Range): void {
    if (this.relationships.length + 1 > this.options.maxEdges) {
      this.limit('maxEdges', this.relationships.length + 1, 'relationships', range);
      return;
    }
    this.relationships.push(rel);
  }

  setClass(ids: readonly string[], classNames: readonly string[]): void {
    for (const id of ids) {
      this.entities.get(id)?.classes.push(...classNames);
      this.subgraphById.get(id)?.classes.push(...classNames);
    }
  }

  addCssStyles(ids: readonly string[], styles: readonly string[]): void {
    for (const id of ids) {
      this.entities.get(id)?.styles.push(...styles);
      this.subgraphById.get(id)?.styles.push(...styles);
    }
  }

  addClass(ids: readonly string[], styles: readonly string[]): void {
    for (const id of ids) {
      let c = this.classes.get(id);
      if (!c) this.classes.set(id, (c = { name: id, styles: [], textStyles: [] }));
      for (const s of styles) {
        if (s.includes('color')) c.textStyles.push(s.replace('fill', 'bgFill'));
        c.styles.push(s);
      }
    }
  }

  setDirection(dir: ErDirection): void {
    this.direction = dir;
  }

  setAccTitle(text: string): void {
    this.accTitle = text.replace(/^\s+/, '');
  }

  setAccDescr(text: string): void {
    this.accDescr = text.replace(/\n\s+/g, '\n');
  }

  /** v12 `addSubGraph`: members from the body's items, deduplicated, each taken once. */
  addSubgraph(
    id: AstId,
    name: string,
    title: string,
    items: readonly ErDocItem[],
    titleMarkdown = false
  ): void {
    const seen = new Set<string>();
    const members: string[] = [];
    let direction: ErDirection | undefined;
    for (const item of items) {
      if (typeof item !== 'string') {
        direction = item.dir;
        continue;
      }
      const t = item.trim();
      if (!t || seen.has(t)) continue;
      seen.add(t);
      if (!this.taken.has(item)) members.push(item);
    }
    for (const m of members) this.taken.add(m);
    const sg: ErSubgraph = { id, name, title: title.trim(), members, classes: [], styles: [] };
    if (direction) sg.direction = direction;
    if (titleMarkdown) sg.titleMarkdown = true;
    this.subgraphs.push(sg);
    this.subgraphById.set(name, sg);
  }

  model(warnings: Diagnostic[]): ErModel {
    const ids = new Set(this.subgraphs.map((s) => s.name));
    const entities: ErEntity[] = [];
    for (const e of this.entities.values()) {
      if (ids.has(e.name)) continue;
      entities.push(e);
    }
    // Members that name neither an entity nor a subgraph (v12 also collected `classDef`,
    // `accTitle` values, … there) place nothing, so they are left out.
    const known = (m: string) => this.entities.has(m) || ids.has(m);
    const model: ErModel = {
      direction: this.direction,
      entities,
      relationships: this.relationships,
      subgraphs: this.subgraphs.map((s) => ({ ...s, members: s.members.filter(known) })),
      classes: [...this.classes.values()],
      accTitle: this.accTitle,
      accDescr: this.accDescr,
      warnings,
    };
    return model;
  }

  /**
   * The first entity or relationship over its cap, `count` with it: reported once, in core's
   * words, and the render fails with `LIMIT` (nothing is drawn). The one before was within the
   * cap, so core's `checkLimit` reports it.
   */
  private limit(limit: 'maxNodes' | 'maxEdges', count: number, what: string, range: Range): void {
    if (this.limited) return;
    this.limited = true;
    checkLimit(this.options, limit, count, this.options[limit], what, range);
  }
}
