/**
 * Model and semantic AST-id builder for the ZenUML parser: manages participants, groups,
 * limits (`maxNodes`, `maxEdges`), symbol occurrences and string/annotator normalisation.
 */
import { checkLimit } from '@mermaid-js/core/limits';
import type { AstId, ParseState, Range } from '@mermaid-js/core/parser-kit';
import { mentionId, parseWarnings } from '@mermaid-js/shared/parser/document';
import { idEscaper } from '@mermaid-js/shared/parser/support';
import { ZENUML_DUPLICATE_STARTER, ZENUML_PARSE } from '../codes.ts';
import { IMPLICIT_STARTER } from '../model.ts';
import type {
  ZenumlGroup,
  ZenumlLateAlias,
  ZenumlModel,
  ZenumlParticipant,
  ZenumlParticipantKind,
  ZenumlStatement,
} from '../model.ts';

const esc = /* @__PURE__ */ idEscaper();

const ANNOTATOR_KINDS: Readonly<Record<string, ZenumlParticipantKind>> = {
  actor: 'actor',
  boundary: 'boundary',
  control: 'control',
  entity: 'entity',
  database: 'database',
  collections: 'collections',
  queue: 'queue',
  starter: 'starter',
  cloud: 'cloud',
};

/** Normalize `@Annotator` (without `@`) to a built-in {@link ZenumlParticipantKind}. */
export function annotatorKind(name: string): ZenumlParticipantKind {
  return ANNOTATOR_KINDS[name.toLowerCase()] ?? 'participant';
}

/** True when `@Annotator` (with or without `@`) is `@return` or `@reply` (case-insensitive). */
export function isReturnAnnotator(raw: string): boolean {
  const lower = raw.toLowerCase();
  return lower === '@return' || lower === '@reply';
}

/** True when `@Annotator` is `@Starter` (case-insensitive). */
export function isStarterAnnotator(raw: string): boolean {
  return raw.toLowerCase() === '@starter';
}

const STRING_ESCAPES: Readonly<Record<string, string>> = {
  n: '\n',
  t: '\t',
  r: '\r',
};

function hasOddTrailingBackslashes(raw: string): boolean {
  let slashes = 0;
  for (let i = raw.length - 2; i >= 1 && raw[i] === '\\'; i--) slashes++;
  return slashes % 2 === 1;
}

function unescapeStringBody(body: string): string {
  let out = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    const next = body[i + 1];
    if (ch === '\\' && next !== undefined) {
      out += STRING_ESCAPES[next] ?? next;
      i++;
    } else if (ch === '"' && next === '"') {
      out += '"';
      i++;
    } else {
      out += ch;
    }
  }
  return out;
}

/** Decode a `"…"` token; returns `{ value, unclosed }`. */
export function decodeString(raw: string): { readonly value: string; readonly unclosed: boolean } {
  if (raw.length < 2 || !raw.endsWith('"') || hasOddTrailingBackslashes(raw)) {
    return { value: raw.slice(1), unclosed: true };
  }
  const body = raw.slice(1, -1);
  const needsUnescape = body.includes('\\') || body.includes('"');
  return { value: needsUnescape ? unescapeStringBody(body) : body, unclosed: false };
}

/** Strip leading `//` and one optional space from a ZenUML comment token. */
export function decodeComment(raw: string): string {
  const body = raw.startsWith('//') ? raw.slice(2) : raw;
  return body.startsWith(' ') ? body.slice(1) : body;
}

/** Strip leading `==` and optional trailing `==` from a divider token. */
export function decodeDivider(raw: string): string {
  let text = raw.trim();
  if (text.startsWith('==')) text = text.slice(2);
  if (text.endsWith('==')) text = text.slice(0, -2);
  return text.trim();
}

export interface ParticipantDeclInfo {
  readonly id: string;
  readonly label?: string;
  readonly kind?: ZenumlParticipantKind;
  readonly annotator?: string;
  readonly stereotype?: string;
  readonly color?: string;
  readonly width?: number;
  readonly groupId?: string;
  readonly isStarter?: boolean;
  readonly nameRange: Range;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type MutableParticipant = Mutable<ZenumlParticipant>;

/** Collects ZenUML model state and semantic AST ids for one parse. */
export class ZenumlBuilder {
  title: string | undefined;
  accTitle: string | undefined;
  accDescr: string | undefined;
  starter: string | undefined;
  hasImplicitStarter = false;

  readonly lateAliases: ZenumlLateAlias[] = [];
  readonly creationLabels = new Map<AstId, string>();

  participantBeforeDeclaration(id: string): ZenumlParticipant | undefined {
    const previous = this.byId.get(id);
    const emoji = this.emojiById.get(id);
    return previous && { ...previous, ...(emoji === undefined ? {} : { emoji }) };
  }

  private readonly participantList: MutableParticipant[] = [];
  private readonly byId = new Map<string, MutableParticipant>();
  private readonly emojiById = new Map<string, string>();
  private readonly groupList: ZenumlGroup[] = [];
  private readonly participantMentions = new Map<string, number>();
  private readonly edgeCounts = new Map<string, number>();
  private readonly fragmentCounts = new Map<string, number>();
  private groupCount = 0;
  private refCount = 0;
  private dividerCount = 0;
  private stmtCount = 0;
  private totalEdges = 0;

  constructor(
    private readonly st: ParseState,
    private readonly maxNodes: number | undefined,
    private readonly maxEdges: number | undefined
  ) {}

  /** Resolve the active caller for a top-level implicit-caller statement. */
  topLevelCaller(): string {
    if (this.starter !== undefined) return this.starter;
    this.hasImplicitStarter = true;
    return IMPLICIT_STARTER;
  }

  /** Semantic AST id for a participant occurrence (`p:A`, `p:A@2`, …). */
  participantAstId(id: string): AstId {
    return mentionId(this.participantMentions, `p:${esc(id)}`);
  }

  /** Semantic AST id for a message (`m:A>B`, `m:A>B#2`, …) and edge-limit check. */
  messageAstId(from: string, to: string, range: Range): AstId {
    this.totalEdges++;
    checkLimit(this.st.diagnostics, 'maxEdges', this.totalEdges, this.maxEdges, 'messages', range);
    const key = `m:${esc(from)}>${esc(to)}`;
    const n = (this.edgeCounts.get(key) ?? 0) + 1;
    this.edgeCounts.set(key, n);
    return n === 1 ? key : `${key}#${n}`;
  }

  fragmentAstId(kind: string): AstId {
    const n = (this.fragmentCounts.get(kind) ?? 0) + 1;
    this.fragmentCounts.set(kind, n);
    return `f:${kind}#${n}`;
  }

  groupAstId(): AstId {
    return `g:${++this.groupCount}`;
  }

  refAstId(): AstId {
    return `ref:${++this.refCount}`;
  }

  dividerAstId(): AstId {
    return `div:${++this.dividerCount}`;
  }

  stmtAstId(): AstId {
    return `st:${++this.stmtCount}`;
  }

  /** Report an unclosed string literal at `range`. */
  reportUnclosedString(range: Range): void {
    this.st.diagnostics.error(
      ZENUML_PARSE,
      'Unclosed string literal; add a closing `"` before the end of the line.',
      range
    );
  }

  /**
   * Reference a participant inside a message or `ref`. Adds it implicitly if not yet seen and
   * records a symbol occurrence (never for {@link IMPLICIT_STARTER}).
   */
  refParticipant(id: string, range: Range): AstId {
    const ast = this.participantAstId(id);
    const existing = this.byId.get(id);
    if (!existing) {
      const p: MutableParticipant = {
        id,
        label: id,
        kind: 'participant',
        explicit: false,
        ast,
      };
      this.byId.set(id, p);
      this.participantList.push(p);
      checkLimit(
        this.st.diagnostics,
        'maxNodes',
        this.participantList.length,
        this.maxNodes,
        'participants',
        range
      );
      this.st.symbol(id, 'participant', range, 'def');
    } else {
      this.st.symbol(id, 'participant', range, 'ref');
    }
    return ast;
  }

  /** Record the `[emoji]` written before a participant name; the first one wins. */
  noteEmoji(id: string, emoji: string): void {
    if (!this.emojiById.has(id)) this.emojiById.set(id, emoji);
  }

  /** Declare or enrich a participant explicitly. */
  declareParticipant(info: ParticipantDeclInfo): { readonly ast: AstId; readonly label: string } {
    const ast = this.participantAstId(info.id);
    let p = this.byId.get(info.id);
    const isNew = p === undefined;
    if (!p) {
      p = {
        id: info.id,
        label: info.label ?? info.id,
        kind: info.kind ?? 'participant',
        explicit: true,
        ast,
      };
      this.byId.set(info.id, p);
      this.participantList.push(p);
      checkLimit(
        this.st.diagnostics,
        'maxNodes',
        this.participantList.length,
        this.maxNodes,
        'participants',
        info.nameRange
      );
    } else {
      p.explicit = true;
      if (info.label !== undefined) p.label = info.label;
      if (info.kind !== undefined && info.kind !== 'participant') p.kind = info.kind;
    }
    this.applyDeclFields(p, info);
    this.st.symbol(info.id, 'participant', info.nameRange, isNew ? 'def' : 'ref');
    return { ast, label: p.label };
  }

  private applyDeclFields(p: MutableParticipant, info: ParticipantDeclInfo): void {
    if (info.annotator !== undefined) p.annotator = info.annotator;
    if (info.stereotype !== undefined) p.stereotype = info.stereotype;
    if (info.color !== undefined) p.color = info.color;
    if (info.width !== undefined) p.width = info.width;
    if (info.groupId !== undefined) p.groupId = info.groupId;
    if (info.isStarter) this.markStarter(p, info.nameRange);
  }

  /** Mark `id` as the diagram's explicit `@Starter`. */
  setStarter(id: string, nameRange: Range): AstId {
    const { ast } = this.declareParticipant({
      id,
      kind: 'starter',
      isStarter: true,
      nameRange,
    });
    return ast;
  }

  private markStarter(p: MutableParticipant, range: Range): void {
    if (this.starter !== undefined && this.starter !== p.id) {
      this.st.diagnostics.warning(
        ZENUML_DUPLICATE_STARTER,
        `Starter \`${this.starter}\` was already declared; \`${p.id}\` replaces it.`,
        range
      );
    }
    p.isStarter = true;
    this.starter = p.id;
  }

  /** Record `createdBy` on a participant instantiated by `new Target()`. */
  markCreated(id: string, createAst: AstId): void {
    const p = this.byId.get(id);
    if (p && p.createdBy === undefined) p.createdBy = createAst;
  }

  /** Add a `group` definition. */
  addGroup(group: ZenumlGroup): void {
    this.groupList.push(group);
  }

  /** Total number of message edges parsed (for `ParseResult.edgeCount`). */
  get edgeCount(): number {
    return this.totalEdges;
  }

  /** Assemble the final serialisable {@link ZenumlModel}. */
  build(statements: readonly ZenumlStatement[], frontMatterTitle?: string): ZenumlModel {
    const participants: ZenumlParticipant[] = this.participantList.map((p) => ({
      id: p.id,
      label: p.label,
      kind: p.kind,
      ...(p.annotator !== undefined ? { annotator: p.annotator } : {}),
      ...(p.stereotype !== undefined ? { stereotype: p.stereotype } : {}),
      ...(p.color !== undefined ? { color: p.color } : {}),
      ...(this.emojiById.has(p.id) ? { emoji: this.emojiById.get(p.id) } : {}),
      ...(p.width !== undefined ? { width: p.width } : {}),
      ...(p.groupId !== undefined ? { groupId: p.groupId } : {}),
      ...(p.isStarter !== undefined ? { isStarter: p.isStarter } : {}),
      explicit: p.explicit,
      ...(p.createdBy !== undefined ? { createdBy: p.createdBy } : {}),
      ast: p.ast,
    }));
    const title = this.title ?? frontMatterTitle;
    return {
      ...(title !== undefined ? { title } : {}),
      ...(this.starter !== undefined ? { starter: this.starter } : {}),
      hasImplicitStarter: this.hasImplicitStarter,
      ...(this.lateAliases.length || this.creationLabels.size
        ? {
            coreRecovery: {
              lateAliases: this.lateAliases,
              creationLabels: Object.fromEntries(this.creationLabels),
            },
          }
        : {}),
      participants,
      groups: this.groupList,
      statements,
      ...(this.accTitle !== undefined ? { accTitle: this.accTitle } : {}),
      ...(this.accDescr !== undefined ? { accDescr: this.accDescr } : {}),
      warnings: parseWarnings(this.st),
    };
  }
}
