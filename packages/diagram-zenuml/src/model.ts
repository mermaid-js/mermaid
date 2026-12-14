/**
 * ZenUML diagram model: plain, serialisable data produced by the parser and consumed by the
 * layout, SVG renderer, ASCII renderer and language facet (R-ARCH-7).
 */
import type { AstId } from '@mermaid-js/core/parser-kit';
import type { Warning } from '@mermaid-js/core';

/**
 * Synthetic caller id used as `from` on top-level implicit-caller messages when the diagram
 * declares no explicit `@Starter`. It is never added to {@link ZenumlModel.participants} and
 * emits no symbol occurrence; {@link ZenumlModel.hasImplicitStarter} marks its presence.
 */
export const IMPLICIT_STARTER = '_STARTER_';

/** Built-in participant shapes recognized from `@Annotator` declarations. */
export const ZENUML_PARTICIPANT_KINDS = [
  'participant',
  'actor',
  'boundary',
  'control',
  'entity',
  'database',
  'collections',
  'queue',
  'starter',
  'cloud',
] as const;

export type ZenumlParticipantKind = (typeof ZENUML_PARTICIPANT_KINDS)[number];

/** Built-in standard annotator names (case-insensitive in source). */
export type ParticipantAnnotator =
  | 'actor'
  | 'boundary'
  | 'control'
  | 'entity'
  | 'database'
  | 'collections'
  | 'queue'
  | 'starter'
  | 'cloud';

export interface ZenumlParticipant {
  readonly id: string;
  readonly label: string;
  readonly kind: ZenumlParticipantKind;
  /** Raw annotator name as written without `@`, e.g. `Actor`, `Database`, `EC2`. */
  readonly annotator?: string;
  /** Stereotype text without `<<` and `>>`. */
  readonly stereotype?: string;
  /** Participant colour as written, e.g. `#E0F7FA`. */
  readonly color?: string;
  /** Emoji shortcode written before the name, e.g. `rocket` for `[rocket]Prod`; the first one wins. */
  readonly emoji?: string;
  /** Optional explicit participant width when written on a declaration. */
  readonly width?: number;
  /** Enclosing {@link ZenumlGroup.id}, when declared inside a `group`. */
  readonly groupId?: string;
  /** True when marked as the diagram starter via `@Starter`. */
  readonly isStarter?: boolean;
  /** True when explicitly declared; false when inferred from a message or `ref`. */
  readonly explicit: boolean;
  /** AST id of the `new` creation message that instantiates this participant. */
  readonly createdBy?: AstId;
  /** `p:<id>` of the first declaration or mention. */
  readonly ast: AstId;
}

export interface ZenumlGroup {
  readonly id: string;
  readonly label?: string;
  readonly color?: string;
  readonly participants: readonly string[];
  /** `g:<ordinal>`. */
  readonly ast: AstId;
}

export interface ZenumlSyncMessage {
  readonly kind: 'sync';
  readonly ast: AstId;
  readonly from: string;
  readonly to: string;
  /** A top-level unqualified call after `@Starter(name)` has a virtual default target in Core. */
  readonly targetsVirtualStarter?: true;
  readonly method: string;
  readonly args?: string;
  readonly assignee?: string;
  readonly assigneeType?: string;
  readonly comment?: string;
  /** True when the source contains an explicit body, including an empty block. */
  readonly hasBlock?: boolean;
  readonly statements: readonly ZenumlStatement[];
}

export interface ZenumlAsyncMessage {
  readonly kind: 'async';
  readonly ast: AstId;
  readonly from: string;
  readonly to: string;
  readonly label: string;
  readonly comment?: string;
}

export interface ZenumlCreateMessage {
  readonly kind: 'create';
  readonly ast: AstId;
  readonly from: string;
  readonly to: string;
  readonly args?: string;
  readonly assignee?: string;
  readonly assigneeType?: string;
  readonly comment?: string;
  /** True when the source contains an explicit body, including an empty block. */
  readonly hasBlock?: boolean;
  readonly statements: readonly ZenumlStatement[];
}

export interface ZenumlReturnMessage {
  readonly kind: 'return';
  readonly ast: AstId;
  readonly from: string;
  readonly to: string;
  readonly label: string;
  /** True for explicit `@return`/`@reply` or `-->` return arrows. */
  readonly explicitArrow?: boolean;
  readonly comment?: string;
}

export type ZenumlFragmentKind = 'alt' | 'loop' | 'opt' | 'par' | 'try' | 'critical' | 'section';

export interface ZenumlFragmentSection {
  /** Section keyword as written: `if`, `else if`, `else`, `while`, `for`, `try`, `catch`, etc. */
  readonly kind: string;
  readonly label?: string;
  readonly statements: readonly ZenumlStatement[];
  readonly ast?: AstId;
}

export interface ZenumlFragment {
  readonly kind: 'fragment';
  readonly ast: AstId;
  readonly fragment: ZenumlFragmentKind;
  readonly label?: string;
  readonly comment?: string;
  readonly sections: readonly ZenumlFragmentSection[];
}

export interface ZenumlRef {
  readonly kind: 'ref';
  readonly ast: AstId;
  readonly participants: readonly string[];
  /** Mermaid's explicit trailing title form retains the original native reference box. */
  readonly explicitLabel?: true;
  readonly label: string;
  readonly comment?: string;
}

export interface ZenumlDivider {
  readonly kind: 'divider';
  readonly ast: AstId;
  readonly label: string;
  readonly comment?: string;
}

export type ZenumlStatement =
  | ZenumlSyncMessage
  | ZenumlAsyncMessage
  | ZenumlCreateMessage
  | ZenumlReturnMessage
  | ZenumlFragment
  | ZenumlRef
  | ZenumlDivider;

export interface ZenumlLateAlias {
  readonly after: AstId;
  readonly ast: AstId;
  readonly name: string;
  readonly label: string;
  readonly previous?: ZenumlParticipant;
}

export interface ZenumlModel {
  /** Source facts for the optional SVG projection; the public document AST stays unchanged. */
  readonly coreRecovery?: {
    readonly lateAliases: readonly ZenumlLateAlias[];
    readonly creationLabels: Readonly<Record<AstId, string>>;
  };
  readonly title?: string;
  /** Explicit `@Starter` participant id, if declared. */
  readonly starter?: string;
  /** True when top-level calls use {@link IMPLICIT_STARTER} with no explicit `@Starter`. */
  readonly hasImplicitStarter: boolean;
  readonly participants: readonly ZenumlParticipant[];
  readonly groups: readonly ZenumlGroup[];
  readonly statements: readonly ZenumlStatement[];
  readonly accTitle?: string;
  readonly accDescr?: string;
  readonly warnings: readonly Warning[];
}
