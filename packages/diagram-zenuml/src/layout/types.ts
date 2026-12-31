import type { MeasuredComment, MeasuredFragmentText } from './measure.ts';
/**
 * Plain-data layout result for `@mermaid-js/diagram-zenuml` (`layoutKind: 'custom'`).
 * Every length is in the active unit profile's units (`px` for SVG, `cell` for ASCII).
 */
import type { AstId } from '@mermaid-js/core/parser-kit';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import type { Rect } from '@mermaid-js/shared/layout';
import type { ZenumlFragmentKind, ZenumlParticipantKind } from '../model.ts';

export type { Rect };

export interface CoreReturnAnchor {
  readonly position: number;
  readonly layers: number;
}

export interface RowPlacement {
  readonly startY: number;
  readonly frameHeader?: number;
  readonly emptyAfter?: ReadonlyMap<string, number>;
}

/** Laid-out participant column (including the optional implicit `_STARTER_` on the far left). */
export interface ParticipantLayout {
  readonly id: string;
  readonly ast: AstId;
  readonly label: string;
  readonly kind: ZenumlParticipantKind;
  readonly isImplicitStarter: boolean;
  readonly isStarter?: boolean;
  readonly annotator?: string;
  readonly stereotype?: string;
  readonly color?: string;
  readonly groupId?: string;
  /** Left edge of the participant box. */
  readonly x: number;
  /** Horizontal centre of the participant box and its lifeline. */
  readonly centerX: number;
  readonly width: number;
  readonly height: number;
  /** Top edge of the top box (equals {@link createdY} when created mid-diagram). */
  readonly topY: number;
  /** Bottom end of the lifeline (also the top edge of the mirrored box when `mirrorActors`). */
  readonly bottomY: number;
  /** Vertical start of the lifeline below the top box/symbol. */
  readonly lifelineTopY: number;
  /** Top edge of the box when instantiated mid-diagram by `new Target()`. */
  readonly createdY?: number;
  /** Theme glyph band height (`zenumlGlyphBand`) when active for figure/database symbols. */
  readonly glyphBand?: number;
  readonly reservedIcon?: true;
  readonly labelBox: MeasuredLabel;
  readonly emoji?: string;
  readonly labelWidth?: number;
  readonly stereotypeBox?: MeasuredLabel;
  /** Badge line for `@Cloud` or custom `@Annotator` labels rendered above the participant name. */
  readonly badgeBox?: MeasuredLabel;
}

/** Laid-out `group` container spanning its member participants. */
export interface GroupLayout {
  readonly id: string;
  readonly ast: AstId;
  readonly rect: Rect;
  readonly label?: string;
  readonly labelBox?: MeasuredLabel;
  readonly color?: string;
  readonly participants: readonly string[];
}

/** Rightmost reach and return row of a self-call loop. */
export interface SelfLoopLayout {
  readonly right: number;
  readonly bottom: number;
}

export type MessageLayoutKind = 'sync' | 'async' | 'create' | 'return';

/** Laid-out message arrow (sync, async, create, return, or implicit assignment return). */
export interface MessageLayout {
  readonly kind: MessageLayoutKind;
  readonly ast: AstId;
  readonly from: string;
  readonly to: string;
  readonly fromX: number;
  readonly toX: number;
  readonly y: number;
  /** Core's self-call element starts above its visible arrow. */
  readonly coreSelfTop?: number;
  readonly coreReturnBottomPad?: number;
  readonly returnType?: string;
  readonly selfAssignment?: {
    readonly name: string;
    readonly equalsX: number;
    readonly signatureX: number;
  };
  readonly selfLoop?: SelfLoopLayout;
  readonly label: string;
  readonly labelBox: MeasuredLabel;
  /** Horizontal centre of {@link labelBox}. */
  readonly labelX: number;
  /** Vertical centre of {@link labelBox}. */
  readonly labelY: number;
  readonly dashed: boolean;
  readonly arrowHead: 'filled' | 'open';
  readonly sequenceNumber?: number;
  /** Position and formatted reference of the visible SVG badge. */
  readonly sequenceBadge?: { readonly rect: Rect; readonly text: string };
  /** True when emitted automatically for an assignment call with no explicit `return`. */
  readonly implicitReturn?: boolean;
}

/** Laid-out activation bar stacked on a participant lifeline. */
export interface ActivationLayout {
  readonly virtualStarter?: true;
  readonly participant: string;
  readonly depth: number;
  readonly rect: Rect;
  readonly ast: AstId;
}

/** Laid-out comment note box attached to a statement. */
export interface CommentLayout {
  readonly ast: AstId;
  readonly rect: Rect;
  readonly labelBox: MeasuredComment;
  readonly text: string;
  readonly baseline?: number;
  readonly lineHeight?: number;
  readonly participant?: string;
}

/** Horizontal section divider inside a multi-section fragment (`else if`, `else`, `catch`, `finally`). */
export interface FragmentSectionLayout {
  readonly ast?: AstId;
  readonly kind: string;
  readonly y: number;
  readonly label?: string;
  readonly labelBox?: MeasuredLabel;
  readonly contentInsetLeft?: number;
  readonly condition?: string;
  readonly conditionWidth?: number;
  readonly keyword?: MeasuredFragmentText;
  readonly labelX?: number;
  readonly labelY?: number;
}

/** Laid-out control-flow fragment frame (`alt`, `loop`, `opt`, `par`, `try`, `critical`, `section`). */
export interface FragmentLayout {
  readonly ast: AstId;
  readonly fragment: ZenumlFragmentKind | 'ref';
  readonly number?: string;
  readonly numberWidth?: number;
  readonly depth: number;
  readonly rect: Rect;
  readonly headerY?: number;
  readonly tabRect: Rect;
  readonly tabLabel: string;
  readonly customTitle?: true;
  readonly svgTabLabel?: MeasuredFragmentText;
  readonly refTitle?: MeasuredLabel;
  readonly refContentInset?: number;
  readonly tabBox: MeasuredLabel;
  readonly guardLabel?: string;
  readonly guardHeading?: MeasuredFragmentText;
  readonly guardCondition?: string;
  readonly guardBox?: MeasuredLabel;
  readonly guardX?: number;
  readonly guardY?: number;
  readonly sections: readonly FragmentSectionLayout[];
}

/** Laid-out `ref` interaction frame spanning its participants. */
export interface RefLayout {
  readonly coreFragment?: FragmentLayout;
  readonly ast: AstId;
  readonly participants: readonly string[];
  readonly rect: Rect;
  readonly tabRect: Rect;
  readonly tabBox: MeasuredLabel;
  readonly labelBox: MeasuredLabel;
  readonly label: string;
}

/** Laid-out `== divider ==` banner spanning the diagram width. */
export interface DividerLayout {
  readonly ast: AstId;
  readonly y: number;
  readonly x1: number;
  readonly x2: number;
  readonly labelRect: Rect;
  readonly labelBox: MeasuredLabel;
  readonly label: string;
}

/** Laid-out diagram title above the header row. */
export interface TitleLayout {
  readonly tabRect?: Rect;
  readonly text: string;
  readonly box: MeasuredLabel;
  readonly x: number;
  readonly y: number;
}

/** Complete laid-out ZenUML diagram consumed by the SVG and ASCII renderers. */
export interface ZenumlLayout {
  readonly units: 'px' | 'cell';
  readonly participants: readonly ParticipantLayout[];
  readonly groups: readonly GroupLayout[];
  readonly messages: readonly MessageLayout[];
  readonly activations: readonly ActivationLayout[];
  readonly comments: readonly CommentLayout[];
  readonly fragments: readonly FragmentLayout[];
  readonly refs: readonly RefLayout[];
  readonly dividers: readonly DividerLayout[];
  readonly title?: TitleLayout;
  readonly mirrorActors: boolean;
  readonly bounds: Rect;
}
