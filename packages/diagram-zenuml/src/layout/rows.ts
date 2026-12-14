/* eslint-disable max-lines, no-nested-ternary -- Preserve the separate cell layout while porting the pixel layout. */
/**
 * Vertical statement walker for ZenUML layout: messages, nested activations, mid-diagram
 * participant creation, comments, control-flow fragments, refs, dividers, and implicit
 * assignment returns.
 */
import { measureCoreFrames } from './core-frame.ts';
import {
  coreMessageHeight,
  layoutCoreVertical,
  type CoreRow,
  type CoreVerticalLayout,
} from './core-vertical.ts';
import { computeReturnDebt } from './core-return-debt.ts';
import { CORE_FRAME_HEADER, CORE_PARTICIPANT_INSET_TOP } from './metrics.ts';
import { coreCommentPosition } from './core-comment.ts';
import { coreReturnEndpoints } from './core-return.ts';
import type { AstId } from '@mermaid-js/core/parser-kit';
import { resolveEmoji } from '../emoji.ts';
import { IMPLICIT_STARTER } from '../model.ts';
import type {
  ZenumlAsyncMessage,
  ZenumlCreateMessage,
  ZenumlDivider,
  ZenumlFragment,
  ZenumlRef,
  ZenumlReturnMessage,
  ZenumlStatement,
  ZenumlSyncMessage,
} from '../model.ts';
import type { ColumnLayoutResult, MeasuredColumn } from './columns.ts';
import {
  assignmentReturn,
  coreTextWidth,
  formatCreateLabel,
  formatSyncLabel,
  half,
  measureCoreComment,
  measureText,
  snap,
  type ZenumlFonts,
  type ZenumlLayoutContext,
} from './measure.ts';
import {
  buildFragmentGuardFields,
  formatGuardLabel,
  fragmentGuardText,
  measureFragmentGuard,
  positionFragmentSections,
} from './fragment-labels.ts';
import type { ZenumlMetrics } from './metrics.ts';
import type {
  ActivationLayout,
  CommentLayout,
  DividerLayout,
  FragmentLayout,
  FragmentSectionLayout,
  MessageLayout,
  MessageLayoutKind,
  Rect,
  RefLayout,
  RowPlacement,
} from './types.ts';

interface OpenActivation {
  readonly virtualStarter?: true;
  readonly participant: string;
  readonly depth: number;
  readonly ast: AstId;
  readonly x: number;
  readonly startY: number;
}

interface OpenFrame {
  readonly depth: number;
  minX: number;
  maxX: number;
  hasContent: boolean;
}

export interface RowLayoutResult {
  readonly messages: MessageLayout[];
  readonly activations: ActivationLayout[];
  readonly comments: CommentLayout[];
  readonly fragments: FragmentLayout[];
  readonly refs: RefLayout[];
  readonly dividers: DividerLayout[];
  readonly createdY: Map<string, number>;
  readonly endY: number;
  readonly coreHeight?: number;
  readonly coreBorders?: { readonly left: number; readonly right: number };
}

// Vertical statement box model from ZenUML Core's LayoutMetrics and Fragment VMs.
const CORE_STATEMENT_MARGIN = 16;
const CORE_FRAGMENT_HEADER = 26;
const CORE_FRAGMENT_GUARD = 28;
const CORE_FRAGMENT_SECTION_SEPARATOR = 9;
const CORE_TRY_SECTION_LABEL = 20;
const CORE_FRAGMENT_BOTTOM = 11;
const CORE_OCCURRENCE_BORDER_BOTTOM = 2;

class RowWalker {
  readonly messages: MessageLayout[] = [];
  readonly activations: ActivationLayout[] = [];
  readonly comments: CommentLayout[] = [];
  readonly fragments: FragmentLayout[] = [];
  readonly refs: RefLayout[] = [];
  readonly dividers: DividerLayout[] = [];
  readonly createdY = new Map<string, number>();

  private y: number;
  private row: CoreRow | undefined;
  private readonly core: CoreVerticalLayout | undefined;
  private readonly debt: ReadonlyMap<string, number>;
  readonly coreFrames: ReturnType<typeof measureCoreFrames> | undefined;

  private seqNo = 0;
  private sequencePath = '';
  private readonly actStacks = new Map<string, OpenActivation[]>();
  private readonly openFrames: OpenFrame[] = [];

  constructor(
    private readonly cols: ColumnLayoutResult,
    private readonly fonts: ZenumlFonts,
    private readonly m: ZenumlMetrics,
    private readonly ctx: ZenumlLayoutContext,
    statements: readonly ZenumlStatement[],
    placement: RowPlacement
  ) {
    this.y = placement.startY;
    this.core = m.cells
      ? undefined
      : layoutCoreVertical(
          statements,
          (stmt) =>
            stmt.comment
              ? Math.max(1, measureCoreComment(stmt.comment, fonts.bold, ctx).lines.length) * 20
              : 0,
          placement.emptyAfter
        );
    this.debt = this.core ? computeReturnDebt(this.core.rows, 16) : new Map();
    this.coreFrames = this.core ? measureCoreFrames(statements, cols) : undefined;
  }

  get endY(): number {
    return this.y;
  }

  get coreHeight(): number | undefined {
    return this.core?.totalHeight;
  }

  private rowTop(row: CoreRow): number {
    return CORE_FRAME_HEADER + row.top + (this.debt.get(row.key) ?? 0);
  }

  walk(statements: readonly ZenumlStatement[], offset = 0, parallel = false): void {
    const parent = this.sequencePath;
    const prefix = parent ? parent + '.' : '';
    for (const [index, stmt] of statements.entries()) {
      this.sequencePath = this.core?.byAst.get(stmt.ast)?.number ?? prefix + (offset + index + 1);
      if (!this.core && parallel && index > 0) this.y += 1;
      this.walkOne(stmt);
    }
    this.sequencePath = parent;
  }

  private walkOne(stmt: ZenumlStatement): void {
    const enclosing = this.row;
    const row = this.core?.byAst.get(stmt.ast);
    this.row = row;
    if (row) this.y = this.rowTop(row);
    if (stmt.comment && !(row && stmt.kind === 'fragment')) {
      this.placeComment(stmt);
    }
    this.dispatchStatement(stmt);
    if (row) this.y = this.rowTop(row) + row.height + CORE_STATEMENT_MARGIN;
    this.row = enclosing;
  }

  private dispatchStatement(stmt: ZenumlStatement): void {
    switch (stmt.kind) {
      case 'sync':
        this.placeSync(stmt);
        break;
      case 'create':
        this.placeCreate(stmt);
        break;
      case 'async':
        this.placeAsync(stmt);
        break;
      case 'return':
        this.placeReturn(stmt);
        break;
      case 'fragment':
        this.placeFragment(stmt);
        break;
      case 'ref':
        this.placeRef(stmt);
        break;
      case 'divider':
        this.placeDivider(stmt);
        break;
    }
  }

  private expandFrames(x1: number, x2: number): void {
    const lo = Math.min(x1, x2);
    const hi = Math.max(x1, x2);
    for (const frame of this.openFrames) {
      frame.minX = Math.min(frame.minX, lo);
      frame.maxX = Math.max(frame.maxX, hi);
      frame.hasContent = true;
    }
  }

  private activeDepth(participant: string): number {
    return this.actStacks.get(participant)?.length ?? 0;
  }

  private anchorX(participant: string, side: 'left' | 'right' | 'center'): number {
    const col = this.cols.byId.get(participant);
    if (!col) return 0;
    const stack = this.actStacks.get(participant);
    if (!stack || stack.length === 0) return col.centerX;
    const top = stack[stack.length - 1]!;
    if (side === 'left') return top.x;
    if (side === 'right') return top.x + this.m.activationWidth;
    return top.x + half(this.m.activationWidth, this.m.cells);
  }

  private pushActivation(
    participant: string,
    ast: AstId,
    startY: number,
    virtualStarter = false
  ): OpenActivation | undefined {
    const col = this.cols.byId.get(participant);
    if (!col && !virtualStarter) return undefined;
    const stack = this.actStacks.get(participant) ?? [];
    const depth = stack.length;
    const center = virtualStarter ? 0 : col!.centerX;
    const x = center - Math.floor(this.m.activationWidth / 2) + depth * this.m.activationStepX;
    const bar: OpenActivation = {
      participant,
      depth,
      ast,
      x,
      startY,
      ...(virtualStarter ? { virtualStarter: true } : {}),
    };
    stack.push(bar);
    this.actStacks.set(participant, stack);
    this.expandFrames(x, x + this.m.activationWidth);
    return bar;
  }

  private popActivation(bar: OpenActivation | undefined, endY: number): void {
    if (!bar) return;
    const stack = this.actStacks.get(bar.participant);
    if (stack && stack.length > 0) stack.pop();
    const height = Math.max(this.m.activationMinHeight, endY - bar.startY);
    const rect: Rect = {
      x: bar.x,
      y: bar.startY,
      width: this.m.activationWidth,
      height: snap(height, this.m.cells),
    };
    this.activations.push({
      participant: bar.participant,
      depth: bar.depth,
      rect,
      ast: bar.ast,
      ...(bar.virtualStarter ? { virtualStarter: true } : {}),
    });
    this.expandFrames(rect.x, rect.x + rect.width);
  }

  private commentAnchorColumn(stmt: ZenumlStatement): MeasuredColumn | undefined {
    if (stmt.kind === 'ref') {
      return stmt.participants.length > 0
        ? this.cols.byId.get(stmt.participants[0]!)
        : this.cols.columns[0];
    }
    if (stmt.kind === 'fragment' || stmt.kind === 'divider') {
      return this.cols.columns[0];
    }
    return this.cols.byId.get(stmt.to) ?? this.cols.byId.get(stmt.from);
  }

  private placeComment(stmt: ZenumlStatement): void {
    const text = stmt.comment ?? '';
    if (!this.m.cells && 'from' in stmt) {
      this.placeCoreComment(stmt, text);
      return;
    }
    const labelBox = measureText(text, this.fonts.small, this.ctx, this.m.commentMaxWidth);
    const width = snap(labelBox.width + 2 * this.m.commentPadX, this.m.cells);
    const height = snap(labelBox.height + 2 * this.m.commentPadY, this.m.cells);
    const anchor = this.commentAnchorColumn(stmt);
    const cx = anchor ? anchor.centerX : half(width, this.m.cells);
    const x = Math.max(0, snap(cx - half(width, this.m.cells), this.m.cells));
    const rect: Rect = { x, y: this.y, width, height };
    this.comments.push({
      ast: stmt.ast,
      rect,
      labelBox,
      text,
      ...(anchor ? { participant: anchor.id } : {}),
    });
    this.expandFrames(rect.x, rect.x + rect.width);
    this.y += height + this.m.commentGapY;
  }

  private placeCoreComment(
    stmt: ZenumlStatement & { readonly from: string; readonly to: string },
    text: string
  ): void {
    const from = this.cols.byId.get(stmt.from);
    const to = this.cols.byId.get(stmt.to);
    const anchor = stmt.kind === 'create' && from && to && from.centerX > to.centerX ? to : from;
    const labelBox = measureCoreComment(text, this.fonts.bold, this.ctx);
    // A taller user-configured participant can extend into the default Core text band.
    const anchorBottom = CORE_FRAME_HEADER + CORE_PARTICIPANT_INSET_TOP + this.cols.headerHeight;
    const top = Math.max(this.y, anchorBottom);
    const placement = coreCommentPosition({
      top,
      anchorX: anchor?.centerX ?? 10,
      insideOccurrence: this.activeDepth(stmt.from) > 0,
      occurrenceSide: Math.floor(this.m.activationWidth / 2),
      startsWithCode: text.trimStart().startsWith('`'),
      lineCount: Math.max(1, labelBox.lines.length),
    });
    const rect = { x: placement.x, y: top, width: labelBox.width, height: placement.height };
    this.comments.push({
      ast: stmt.ast,
      rect,
      labelBox,
      text,
      baseline: placement.baseline,
      lineHeight: placement.lineHeight,
      ...(anchor ? { participant: anchor.id } : {}),
    });
    this.expandFrames(rect.x, rect.x + rect.width);
    this.y += rect.height;
  }

  private nextSequenceNumber(implicitReturn?: boolean): number | undefined {
    return this.m.showSequenceNumbers && !implicitReturn ? ++this.seqNo : undefined;
  }

  private resolveTargetX(
    to: string,
    toCol: MeasuredColumn | undefined,
    ltr: boolean,
    kind: MessageLayoutKind,
    toBoxEdge?: boolean
  ): number {
    if (toBoxEdge && toCol) return ltr ? toCol.x : toCol.x + toCol.width;
    if (!this.m.cells && toCol && (kind === 'sync' || kind === 'async')) {
      const side = Math.floor(this.m.activationWidth / 2);
      const depth = this.activeDepth(to);
      const direction = ltr ? -1 : 1;
      return (
        toCol.centerX +
        (kind === 'sync' ? direction * side + depth * side : direction * depth * side)
      );
    }
    return this.anchorX(to, ltr ? 'left' : 'right');
  }

  private resolveMessageEndpoints(
    opts: {
      readonly from: string;
      readonly to: string;
      readonly kind: MessageLayoutKind;
      readonly toBoxEdge?: boolean;
    },
    fromCol: MeasuredColumn | undefined,
    toCol: MeasuredColumn | undefined
  ): { readonly fromX: number; readonly toX: number } {
    if (!this.m.cells && opts.kind === 'return' && fromCol && toCol) {
      return coreReturnEndpoints(
        { position: fromCol.centerX, layers: this.activeDepth(opts.from) },
        { position: toCol.centerX, layers: this.activeDepth(opts.to) },
        Math.floor(this.m.activationWidth / 2)
      );
    }
    const ltr = (fromCol?.centerX ?? 0) <= (toCol?.centerX ?? 0);
    const depth = this.activeDepth(opts.from);
    const fromX =
      !this.m.cells && fromCol && depth > 0 && opts.kind !== 'return'
        ? fromCol.centerX + (depth - (ltr ? 0 : 2)) * this.m.activationStepX
        : this.anchorX(opts.from, ltr ? 'right' : 'left');
    const toX = this.resolveTargetX(opts.to, toCol, ltr, opts.kind, opts.toBoxEdge);
    return { fromX, toX };
  }

  private recordMessage(
    opts: {
      readonly kind: MessageLayoutKind;
      readonly ast: AstId;
      readonly from: string;
      readonly to: string;
      readonly label: string;
      readonly dashed: boolean;
      readonly arrowHead: 'filled' | 'open';
      readonly implicitReturn?: boolean;
      readonly returnOrdinal?: number;
    },
    coords: {
      readonly fromX: number;
      readonly toX: number;
      readonly y: number;
      readonly labelX: number;
      readonly labelY: number;
      readonly selfLoop?: MessageLayout['selfLoop'];
      readonly coreSelfTop?: number;
    },
    labelBox: ReturnType<typeof measureText>,
    sequenceNumber: number | undefined
  ): MessageLayout {
    const sequenceBadge = this.measureSequenceBadge(coords, opts.kind, opts.returnOrdinal);
    const coreReturnBottomPad =
      opts.kind === 'return' && !opts.implicitReturn && this.row?.height === 0 ? 45.5 : undefined;
    const msg: MessageLayout = {
      kind: opts.kind,
      ast: opts.ast,
      from: opts.from,
      to: opts.to,
      fromX: coords.fromX,
      toX: coords.toX,
      y: coords.y,
      ...(coords.coreSelfTop === undefined ? {} : { coreSelfTop: coords.coreSelfTop }),
      ...(coreReturnBottomPad === undefined ? {} : { coreReturnBottomPad }),
      ...(coords.selfLoop ? { selfLoop: coords.selfLoop } : {}),
      label: opts.label,
      labelBox,
      labelX: coords.labelX,
      labelY: coords.labelY,
      dashed: opts.dashed,
      arrowHead: opts.arrowHead,
      ...(sequenceNumber !== undefined ? { sequenceNumber } : {}),
      ...(sequenceBadge !== undefined ? { sequenceBadge } : {}),
      ...(opts.implicitReturn ? { implicitReturn: true } : {}),
    };
    this.messages.push(msg);
    return msg;
  }

  private measureSequenceBadge(
    coords: Pick<MessageLayout, 'fromX' | 'toX' | 'y' | 'selfLoop' | 'coreSelfTop'>,
    kind: MessageLayoutKind,
    returnOrdinal?: number
  ): MessageLayout['sequenceBadge'] {
    if (this.m.cells || !this.m.showSequenceNumbers) return undefined;
    const ref =
      returnOrdinal === undefined ? this.sequencePath : this.sequencePath + '.' + returnOrdinal;
    const width = this.ctx.measurer.width(ref, this.fonts.small, 0) + 8;
    const straight = !coords.selfLoop && kind !== 'return';
    const right = Math.min(coords.fromX, coords.toX) - 4 + (straight || coords.selfLoop ? 1 : 0);
    const baseline =
      coords.coreSelfTop !== undefined
        ? coords.coreSelfTop + 12
        : kind === 'return'
          ? Math.floor(coords.y) - 3
          : kind === 'create'
            ? coords.y - 3
            : coords.y - 3.5;
    return { text: ref, rect: { x: right - width, y: baseline - 12, width, height: 16 } };
  }

  private emitMessage(opts: {
    readonly virtualStarter?: boolean;
    readonly kind: MessageLayoutKind;
    readonly ast: AstId;
    readonly from: string;
    readonly to: string;
    readonly label: string;
    readonly dashed: boolean;
    readonly arrowHead: 'filled' | 'open';
    readonly toBoxEdge?: boolean;
    readonly implicitReturn?: boolean;
    readonly returnOrdinal?: number;
  }): MessageLayout {
    const labelBox = measureText(opts.label, this.fonts.main, this.ctx, Infinity, 'edge');
    const sequenceNumber = this.nextSequenceNumber(opts.implicitReturn);

    const selfReturn = !this.m.cells && opts.kind === 'return' && opts.from === opts.to;
    if (opts.from === opts.to && !selfReturn && !opts.virtualStarter) {
      return this.emitSelfMessage(opts, labelBox, sequenceNumber);
    }

    const fromCol = this.cols.byId.get(opts.from);
    const toCol = this.cols.byId.get(opts.to);
    const endpoint = this.resolveMessageEndpoints(opts, fromCol, toCol);
    const fromX = opts.virtualStarter ? this.anchorX(opts.from, 'left') : endpoint.fromX;
    const toX = opts.virtualStarter ? Math.floor(this.m.activationWidth / 2) : endpoint.toX;
    const msgY = this.messageY(opts.kind, opts.implicitReturn, labelBox);
    const direction = Math.sign(toX - fromX);
    const labelX = selfReturn
      ? fromX + 20 + labelBox.width / 2
      : (fromX + toX) / 2 +
        (this.m.cells ? 0 : (opts.kind === 'return' ? 0 : 0.5) - direction * 3.5);
    const labelY = this.m.cells
      ? msgY - this.m.messageLabelGap - labelBox.height / 2
      : Math.min(msgY - 2.5 + labelBox.height / 2 - labelBox.baseline, msgY - labelBox.height / 2);
    const msg = this.recordMessage(
      opts,
      { fromX, toX, y: msgY, labelX, labelY },
      labelBox,
      sequenceNumber
    );
    const halfLabel = labelBox.width / 2;
    this.expandFrames(
      Math.min(fromX, toX, labelX - halfLabel),
      Math.max(fromX, toX, labelX + halfLabel)
    );
    this.y = msgY + this.m.messageRowGap;
    return msg;
  }

  private messageY(
    kind: MessageLayoutKind,
    implicitReturn: boolean | undefined,
    labelBox: ReturnType<typeof measureText>
  ): number {
    const labelHeight = this.m.cells ? labelBox.height : 15 * labelBox.lines.length;
    const row = this.row;
    const standardCall = row && (kind === 'sync' || kind === 'async');
    const keywordReturn = row && kind === 'return' && !implicitReturn;
    return standardCall
      ? this.rowTop(row) + row.commentHeight + coreMessageHeight(kind, false) - 0.5
      : keywordReturn
        ? this.rowTop(row) + (row.height === 0 ? 16.5 : 15.5)
        : snap(this.y + labelHeight + this.m.messageLabelGap, this.m.cells);
  }

  private emitSelfMessage(
    opts: {
      readonly kind: MessageLayoutKind;
      readonly ast: AstId;
      readonly from: string;
      readonly to: string;
      readonly label: string;
      readonly dashed: boolean;
      readonly arrowHead: 'filled' | 'open';
      readonly implicitReturn?: boolean;
      readonly returnOrdinal?: number;
    },
    labelBox: ReturnType<typeof measureText>,
    sequenceNumber: number | undefined
  ): MessageLayout {
    const row = this.row;
    const column = this.cols.byId.get(opts.from);
    const startX =
      row && column
        ? column.centerX + this.activeDepth(opts.from) * Math.floor(this.m.activationWidth / 2)
        : this.anchorX(opts.from, 'right');
    const coreTop = row ? CORE_FRAME_HEADER + row.top + row.commentHeight : undefined;
    const { msgY, right, bottom } = this.selfLoopGeometry(startX, coreTop, opts.kind, labelBox);
    const labelX =
      coreTop === undefined
        ? startX + Math.max(this.m.selfLoopReach / 2, labelBox.width / 2)
        : startX + 6 + labelBox.width / 2;
    const labelY =
      coreTop === undefined
        ? msgY - this.m.messageLabelGap - labelBox.height / 2
        : Math.min(
            msgY - labelBox.height / 2,
            coreTop + (opts.kind === 'async' ? 15 : 12) - labelBox.baseline + labelBox.height / 2
          );
    const msg = this.recordMessage(
      opts,
      {
        fromX: startX,
        toX: startX,
        y: msgY,
        labelX,
        labelY,
        selfLoop: { right, bottom },
        ...(coreTop === undefined ? {} : { coreSelfTop: coreTop }),
      },
      labelBox,
      sequenceNumber
    );
    const labelRight = labelX + labelBox.width / 2;
    this.expandFrames(startX, Math.max(right, labelRight));
    this.y = bottom + this.m.selfLoopAfterGap;
    return msg;
  }

  private selfLoopGeometry(
    startX: number,
    coreTop: number | undefined,
    kind: MessageLayoutKind,
    labelBox: ReturnType<typeof measureText>
  ): { msgY: number; right: number; bottom: number } {
    const msgY =
      coreTop === undefined
        ? snap(this.y + labelBox.height + this.m.messageLabelGap, this.m.cells)
        : coreTop + (kind === 'async' ? 22 : 16);
    const right = snap(startX + this.m.selfLoopReach, this.m.cells);
    const drop =
      coreTop !== undefined
        ? coreMessageHeight(kind === 'async' ? 'async' : 'sync', true)
        : this.m.selfLoopDrop;
    const bottom = snap(
      (coreTop ?? msgY) + (coreTop === undefined ? drop : kind === 'async' ? 35 : 29),
      this.m.cells
    );
    return { msgY, right, bottom };
  }

  private finishCallActivation(
    stmt: ZenumlSyncMessage | ZenumlCreateMessage,
    bar: OpenActivation | undefined,
    barStart: number,
    alwaysPadBottom: boolean
  ): void {
    const assigned = assignmentReturn(stmt);
    if (assigned !== undefined) {
      const retMsg = this.emitMessage({
        kind: 'return',
        ast: stmt.ast,
        from: stmt.to,
        to: stmt.from,
        label: assigned,
        dashed: true,
        arrowHead: 'open',
        implicitReturn: true,
        returnOrdinal: stmt.statements.length + 1,
      });
      this.popActivation(bar, retMsg.selfLoop ? retMsg.selfLoop.bottom : retMsg.y);
      return;
    }
    if (!bar && !alwaysPadBottom) return;
    const barEnd = Math.max(
      barStart + this.m.activationMinHeight,
      this.y - this.m.messageRowGap / 2
    );
    this.popActivation(bar, barEnd);
    this.y = Math.max(this.y, barEnd + this.m.activationPadBottom);
  }

  private runCallBody(
    stmt: ZenumlSyncMessage | ZenumlCreateMessage,
    barStart: number,
    alwaysActivate: boolean
  ): void {
    if (this.row) {
      this.runCoreCallBody(stmt, barStart, this.row);
      return;
    }
    const hasNested = stmt.statements.length > 0;
    const needsBar = alwaysActivate || hasNested || stmt.assignee !== undefined;
    const top = !this.m.cells && stmt.kind === 'sync' ? barStart - 1.5 : barStart;
    const bar = needsBar ? this.pushActivation(stmt.to, stmt.ast, top) : undefined;
    if (!this.m.cells && stmt.kind === 'sync' && stmt.from !== stmt.to && !stmt.assignee) {
      if (hasNested) {
        this.walk(stmt.statements);
        const end = this.y + CORE_OCCURRENCE_BORDER_BOTTOM;
        this.popActivation(bar, end);
        this.y = end + CORE_STATEMENT_MARGIN;
      } else {
        // Core budgets 22px after the message and paints a 24px minimum occurrence.
        this.popActivation(bar, top + this.m.activationMinHeight);
        this.y += this.m.activationMinHeight - CORE_OCCURRENCE_BORDER_BOTTOM;
      }
      return;
    }
    if (hasNested) {
      this.walk(stmt.statements);
    } else if (alwaysActivate || bar) {
      this.y = Math.max(this.y, barStart + this.m.activationMinHeight);
    }
    this.finishCallActivation(stmt, bar, barStart, alwaysActivate);
  }

  private runCoreCallBody(
    stmt: ZenumlSyncMessage | ZenumlCreateMessage,
    barStart: number,
    row: CoreRow
  ): void {
    const isSync = stmt.kind === 'sync';
    const top = barStart - (isSync ? 1.5 : 2);
    const virtualStarter = stmt.kind === 'sync' && stmt.targetsVirtualStarter === true;
    const bar = this.pushActivation(
      virtualStarter ? IMPLICIT_STARTER : stmt.to,
      stmt.ast,
      top,
      virtualStarter
    );
    this.walk(stmt.statements);
    const messageHeight = isSync ? coreMessageHeight('sync', row.isSelf) : 40;
    const innerDebt = this.debt.get('inner:' + stmt.ast) ?? 0;
    const assignment = assignmentReturn(stmt);
    const height = isSync
      ? row.height -
        messageHeight -
        row.commentHeight +
        2 +
        innerDebt +
        (assignment && row.hasBlock ? 4 : 0)
      : Math.max(this.rowTop(row) + row.height - top, 24);
    this.popActivation(bar, top + height);
    if (!assignment) return;

    this.emitCoreAssignmentReturn(stmt, assignment, top + height - 2, bar?.depth ?? 0);
  }

  // Core places the synthetic return at the bottom of the occurrence.
  private assignmentReturnEndpoints(
    stmt: ZenumlSyncMessage | ZenumlCreateMessage,
    barDepth: number
  ): { fromX: number; toX: number } {
    const from = this.cols.byId.get(stmt.to)?.centerX ?? 0;
    const to = this.cols.byId.get(stmt.from)?.centerX ?? 0;
    const side = Math.floor(this.m.activationWidth / 2);
    const ltr = to < from;
    const fromX = from + (ltr ? -side : side) + 1 + barDepth * side;
    const senderDepth = this.activeDepth(stmt.from);
    const toX = to + this.assignmentReturnTargetShift(stmt.kind === 'sync', senderDepth, ltr, side);
    return { fromX, toX };
  }

  private assignmentReturnTargetShift(
    sync: boolean,
    senderDepth: number,
    ltr: boolean,
    side: number
  ): number {
    if (!sync)
      return senderDepth ? Math.max(senderDepth - 1, 0) * side + (ltr ? side + 2 : -side) : 0;
    if (senderDepth === 0) return ltr ? 2 : 1;
    return ltr ? senderDepth * side + 2 : (senderDepth - 2) * side;
  }

  private emitCoreAssignmentReturn(
    stmt: ZenumlSyncMessage | ZenumlCreateMessage,
    assignment: string,
    y: number,
    barDepth: number
  ): void {
    const { fromX, toX } = this.assignmentReturnEndpoints(stmt, barDepth);
    const labelBox = measureText(assignment, this.fonts.main, this.ctx, Infinity, 'edge');
    const opts = {
      kind: 'return' as const,
      ast: stmt.ast,
      from: stmt.to,
      to: stmt.from,
      label: assignment,
      dashed: true,
      arrowHead: 'open' as const,
      implicitReturn: true,
      returnOrdinal: stmt.statements.length + 1,
    };
    const labelX = (fromX + toX) / 2 + (fromX > toX ? 3.5 : -3.5);
    this.recordMessage(
      opts,
      {
        fromX,
        toX,
        y,
        labelX,
        labelY: Math.min(y - labelBox.height / 2, y - 3 + labelBox.height / 2 - labelBox.baseline),
      },
      labelBox,
      undefined
    );
  }

  private placeSync(stmt: ZenumlSyncMessage): void {
    const msg = this.emitMessage({
      kind: 'sync',
      virtualStarter: !this.m.cells && stmt.targetsVirtualStarter,
      ast: stmt.ast,
      from: stmt.from,
      to: stmt.to,
      label: formatSyncLabel(stmt, this.m.cells),
      dashed: false,
      arrowHead: 'filled',
    });
    const barStart =
      msg.coreSelfTop !== undefined && this.row
        ? this.rowTop(this.row) + this.row.commentHeight + coreMessageHeight('sync', true) - 0.5
        : (msg.selfLoop?.bottom ?? msg.y);
    this.runCallBody(stmt, barStart, true);
  }

  private placeCreatedBox(stmt: ZenumlCreateMessage, toCol: MeasuredColumn): number {
    if (this.row && this.core) {
      const top = Math.max(
        CORE_FRAME_HEADER + 28,
        CORE_FRAME_HEADER + (this.core.creationTops.get(stmt.to) ?? this.row.top)
      );
      this.createdY.set(stmt.to, top);
      const label = formatCreateLabel(stmt, false);
      const labelBox = measureText(label, this.fonts.main, this.ctx, Infinity, 'edge');
      const from = this.cols.byId.get(stmt.from)?.centerX ?? 0;
      const ltr = from <= toCol.centerX;
      const depth = this.activeDepth(stmt.from);
      const fromX = from + (ltr ? 1 : -1) * depth * Math.floor(this.m.activationWidth / 2);
      const toX = ltr ? toCol.x : toCol.x + toCol.width;
      const y = top + toCol.height / 2;
      const labelX = (fromX + toX) / 2 + (ltr ? -2.5 : 3.5);
      this.recordMessage(
        {
          kind: 'create',
          ast: stmt.ast,
          from: stmt.from,
          to: stmt.to,
          label,
          dashed: true,
          arrowHead: 'open',
        },
        {
          fromX,
          toX,
          y,
          labelX,
          labelY: Math.min(
            y - labelBox.height / 2,
            y - 3 + labelBox.height / 2 - labelBox.baseline
          ),
        },
        labelBox,
        this.nextSequenceNumber()
      );
      this.expandFrames(toCol.x, toCol.x + toCol.width);
      return top + toCol.height;
    }
    const label = formatCreateLabel(stmt, this.m.cells);
    const labelBox = measureText(label, this.fonts.main, this.ctx, Infinity, 'edge');
    const boxTopY = snap(this.y, this.m.cells);
    this.createdY.set(stmt.to, boxTopY);
    const midY = snap(boxTopY + half(toCol.height, this.m.cells), this.m.cells);
    this.y = Math.max(this.y, midY - labelBox.height - this.m.messageLabelGap);
    const msg = this.emitMessage({
      kind: 'create',
      ast: stmt.ast,
      from: stmt.from,
      to: stmt.to,
      label,
      dashed: false,
      arrowHead: 'filled',
      toBoxEdge: true,
    });
    // Re-align the created box vertically so the create arrow lands inside its side edge.
    const alignedTopY = snap(msg.y - half(toCol.height, this.m.cells), this.m.cells);
    const finalTopY = Math.max(boxTopY, alignedTopY);
    this.createdY.set(stmt.to, finalTopY);
    this.expandFrames(toCol.x, toCol.x + toCol.width);
    const barStart = finalTopY + toCol.height;
    this.y = Math.max(this.y, barStart + this.m.messageRowGap / 2);
    return barStart;
  }

  private canCreateParticipantBox(
    stmt: ZenumlCreateMessage,
    toCol: MeasuredColumn | undefined
  ): toCol is MeasuredColumn {
    return (
      toCol !== undefined &&
      toCol.createdBy === stmt.ast &&
      stmt.from !== stmt.to &&
      !this.createdY.has(stmt.to)
    );
  }

  private placeCreate(stmt: ZenumlCreateMessage): void {
    const toCol = this.cols.byId.get(stmt.to);
    let barStart: number;
    if (this.canCreateParticipantBox(stmt, toCol)) {
      barStart = this.placeCreatedBox(stmt, toCol);
    } else {
      const msg = this.emitMessage({
        kind: 'create',
        ast: stmt.ast,
        from: stmt.from,
        to: stmt.to,
        label: formatCreateLabel(stmt, this.m.cells),
        dashed: false,
        arrowHead: 'filled',
      });
      barStart = msg.selfLoop ? msg.selfLoop.bottom : msg.y;
    }
    this.runCallBody(stmt, barStart, false);
  }

  private placeAsync(stmt: ZenumlAsyncMessage): void {
    this.emitMessage({
      kind: 'async',
      ast: stmt.ast,
      from: stmt.from,
      to: stmt.to,
      label: stmt.label,
      dashed: false,
      arrowHead: 'open',
    });
  }

  private placeReturn(stmt: ZenumlReturnMessage): void {
    this.emitMessage({
      kind: 'return',
      ast: stmt.ast,
      from: stmt.from,
      to: stmt.to,
      label: stmt.label,
      dashed: true,
      arrowHead: 'open',
    });
  }

  private fragmentHorizontalSpan(
    frame: OpenFrame,
    depth: number,
    tabW: number,
    guardW: number,
    sections: readonly FragmentSectionLayout[]
  ): [number, number] {
    const padX = this.m.fragmentPadX + depth * this.m.fragmentNestStepX;
    let x1: number;
    let x2: number;
    if (frame.hasContent) {
      x1 = snap(frame.minX - padX, this.m.cells);
      x2 = snap(frame.maxX + padX, this.m.cells);
    } else {
      const firstCol = this.cols.columns[0];
      const lastCol = this.cols.columns[this.cols.columns.length - 1];
      x1 = firstCol ? firstCol.x : 0;
      x2 = lastCol ? lastCol.x + lastCol.width : mFallbackWidth(this.m);
    }

    const headerMinW =
      tabW +
      (guardW > 0 ? this.m.fragmentGuardGapX + guardW + this.m.fragmentTabPadX : 0) +
      this.m.fragmentTabPadX;
    const sectionMinW = sections.reduce(
      (acc, s) => Math.max(acc, (s.labelBox?.width ?? 0) + 2 * this.m.fragmentTabPadX),
      0
    );
    const minW = Math.max(headerMinW, sectionMinW);
    if (x2 - x1 < minW) x2 = snap(x1 + minW, this.m.cells);
    return [x1, x2];
  }

  private placeFragmentDivider(
    sec: ZenumlFragment['sections'][number],
    kind: ZenumlFragment['fragment'],
    previousY: number
  ): FragmentSectionLayout {
    if (!this.m.cells) this.y += CORE_FRAGMENT_SECTION_SEPARATOR;
    const first = sec.statements[0];
    const row = first && this.core?.byAst.get(first.ast);
    const divY = row
      ? CORE_FRAME_HEADER +
        row.top -
        (kind === 'try' ? CORE_TRY_SECTION_LABEL : CORE_FRAGMENT_GUARD) -
        17
      : this.m.cells
        ? snap(this.y, true)
        : previousY;
    const secText = formatGuardLabel(sec.kind, sec.label, false);
    const secBox = secText
      ? measureText(secText, this.fonts.small, this.ctx, Infinity, undefined, false)
      : undefined;
    const coreHeight = kind === 'try' ? CORE_TRY_SECTION_LABEL : CORE_FRAGMENT_GUARD;
    const cellHeight = Math.max(
      this.m.fragmentSectionHeaderH,
      (secBox?.height ?? 0) + this.m.fragmentSectionGapY
    );
    this.y = divY + (this.m.cells ? cellHeight : coreHeight);
    return this.fragmentDividerLabel(sec, kind, divY, secText, secBox);
  }

  private fragmentDividerLabel(
    sec: ZenumlFragment['sections'][number],
    kind: ZenumlFragment['fragment'],
    divY: number,
    secText: string | undefined,
    secBox: ReturnType<typeof measureText> | undefined
  ): FragmentSectionLayout {
    const sectionFont = kind === 'try' ? this.fonts.bold : this.fonts.small;
    const condition = sec.label ?? '';
    const keywordWidth = this.m.cells
      ? undefined
      : coreTextWidth(sec.kind, sectionFont, this.ctx, 'small-caps');
    const conditionWidth = this.m.cells
      ? undefined
      : coreTextWidth(condition, this.fonts.bold, this.ctx, 'svg');
    return {
      ...(sec.ast !== undefined ? { ast: sec.ast } : {}),
      kind: sec.kind,
      y: divY,
      ...(keywordWidth === undefined ? {} : { keywordWidth, condition, conditionWidth }),
      ...(secText !== undefined ? { label: secText } : {}),
      ...(secBox !== undefined ? { labelBox: secBox } : {}),
    };
  }

  private walkFragmentSections(stmt: ZenumlFragment, topY: number): FragmentSectionLayout[] {
    const sections: FragmentSectionLayout[] = [];
    let offset = 0;
    for (let i = 0; i < stmt.sections.length; i++) {
      const sec = stmt.sections[i]!;
      if (i > 0) {
        sections.push(this.placeFragmentDivider(sec, stmt.fragment, sections.at(-1)?.y ?? topY));
      }
      if (!this.m.cells && sec.statements.length > 0) this.y += CORE_STATEMENT_MARGIN;
      this.walk(sec.statements, offset, !this.m.cells && stmt.fragment === 'par');
      offset += sec.statements.length;
    }
    return sections;
  }

  private measureTab(label: string): {
    readonly tabBox: ReturnType<typeof measureText>;
    readonly tabW: number;
    readonly tabH: number;
  } {
    const tabBox = measureText(label, this.fonts.bold, this.ctx);
    const tabW = snap(tabBox.width + 2 * this.m.fragmentTabPadX, this.m.cells);
    const tabPadY = this.m.cells ? 0 : 6;
    const tabH = snap(Math.max(this.m.fragmentTabHeight, tabBox.height + tabPadY), this.m.cells);
    return { tabBox, tabW, tabH };
  }

  private addCoreParallelSeparators(
    stmt: ZenumlFragment,
    sections: FragmentSectionLayout[],
    contentInsetLeft: number
  ): void {
    if (stmt.fragment !== 'par' || !this.core) return;
    for (const statement of stmt.sections[0]?.statements.slice(1) ?? []) {
      const row = this.core.byAst.get(statement.ast);
      if (row) sections.push({ kind: 'par', y: CORE_FRAME_HEADER + row.top - 1, contentInsetLeft });
    }
  }

  private placeCoreFragmentComment(
    stmt: ZenumlFragment,
    left: number,
    top: number,
    height: number
  ): void {
    if (!stmt.comment || !height) return;
    const labelBox = measureCoreComment(stmt.comment, this.fonts.bold, this.ctx);
    this.comments.push({
      ast: stmt.ast,
      text: stmt.comment,
      rect: { x: left + 1, y: top + 1, width: labelBox.width, height },
      labelBox,
      baseline: top + 16,
      lineHeight: 20,
    });
  }

  private fragmentHeading(stmt: ZenumlFragment) {
    const customTitle = !this.m.cells && stmt.fragment === 'section' ? stmt.label : undefined;
    if (customTitle) {
      const guard: ReturnType<typeof fragmentGuardText> = {};
      return {
        title: { tabLabel: customTitle, customTitle: true as const },
        ...this.measureTab(customTitle),
        guardH: 0,
        guardLabel: undefined,
        guardBox: undefined,
        guard,
      };
    }
    return {
      title: { tabLabel: stmt.fragment },
      ...this.measureTab(stmt.fragment),
      ...measureFragmentGuard(stmt, this.fonts, this.ctx, this.m),
      guard: fragmentGuardText(stmt),
    };
  }

  private placeFragment(stmt: ZenumlFragment): void {
    const depth = this.openFrames.length;
    const topY = snap(this.y, this.m.cells);
    const commentHeight = this.row?.commentHeight ?? 0;
    const { title, tabBox, tabW, tabH, guardLabel, guardBox, guardH, guard } =
      this.fragmentHeading(stmt);

    const frame: OpenFrame = {
      depth,
      minX: Infinity,
      maxX: -Infinity,
      hasContent: false,
    };
    this.openFrames.push(frame);
    const headerH = Math.max(tabH, guardH);
    const primaryGuard = stmt.fragment === 'alt' || Boolean(guardLabel);
    this.y =
      topY +
      (this.m.cells
        ? headerH + this.m.fragmentPadTop
        : CORE_FRAGMENT_HEADER + commentHeight + (primaryGuard ? CORE_FRAGMENT_GUARD : 0));
    const sections = this.walkFragmentSections(stmt, topY);
    this.openFrames.pop();

    const [fallbackX1, fallbackX2] = this.fragmentHorizontalSpan(
      frame,
      depth,
      tabW,
      guardBox?.width ?? 0,
      sections
    );
    const coreFrame = this.coreFrames?.frames.get(stmt.ast);
    if (sections.length === 0 && coreFrame) {
      this.addCoreParallelSeparators(stmt, sections, coreFrame.contentInsetLeft);
    }
    const x1 = coreFrame?.x1 ?? fallbackX1;
    const x2 = coreFrame?.x2 ?? fallbackX2;
    const minBottomY = topY + headerH + this.m.fragmentPadTop + this.m.fragmentPadBottom;
    const bottomY = this.m.cells
      ? snap(Math.max(this.y + this.m.fragmentPadBottom, minBottomY), true)
      : this.row
        ? this.rowTop(this.row) + this.row.height
        : this.y + CORE_FRAGMENT_BOTTOM;
    const rect: Rect = { x: x1, y: topY, width: x2 - x1, height: bottomY - topY };
    const tabRect: Rect = { x: x1, y: topY, width: tabW, height: tabH };

    this.placeCoreFragmentComment(stmt, x1, topY, commentHeight);

    this.recordFragment(stmt, {
      depth,
      rect,
      tabRect,
      topY,
      commentHeight,
      title,
      tabBox,
      guardLabel,
      guardBox,
      guard,
      sections,
    });

    this.expandFrames(rect.x, rect.x + rect.width);
    this.y = bottomY + (this.m.cells ? this.m.fragmentAfterGap : CORE_STATEMENT_MARGIN);
  }

  private recordFragment(
    stmt: ZenumlFragment,
    placement: Pick<
      ReturnType<RowWalker['fragmentHeading']>,
      'title' | 'tabBox' | 'guardLabel' | 'guardBox' | 'guard'
    > & {
      depth: number;
      rect: Rect;
      tabRect: Rect;
      topY: number;
      commentHeight: number;
      sections: FragmentSectionLayout[];
    }
  ): void {
    const {
      depth,
      rect,
      tabRect,
      topY,
      commentHeight,
      title,
      tabBox,
      guardLabel,
      guardBox,
      guard,
      sections,
    } = placement;
    const number = this.m.showSequenceNumbers ? this.sequencePath : undefined;
    const numberWidth =
      number === undefined
        ? 0
        : Math.ceil(this.ctx.measurer.width(number, this.fonts.small, 0) * 64) / 64;
    const guardKeywordWidth = guard.guardKeyword
      ? coreTextWidth(guard.guardKeyword, this.fonts.small, this.ctx, 'small-caps')
      : undefined;
    this.fragments.push({
      ast: stmt.ast,
      ...(number !== undefined ? { number, numberWidth } : {}),
      fragment: stmt.fragment,
      depth,
      rect,
      tabRect,
      ...(!this.m.cells ? { headerY: topY + 1 + commentHeight } : {}),
      ...title,
      tabBox,
      ...buildFragmentGuardFields(guardLabel, guardBox, tabRect, topY, this.m),
      ...guard,
      ...(guardKeywordWidth === undefined ? {} : { guardKeywordWidth }),
      sections: positionFragmentSections(sections, rect.x, this.m),
    });
  }

  private placeRef(stmt: ZenumlRef): void {
    const targets = stmt.participants
      .map((id) => this.cols.byId.get(id))
      .filter((c): c is MeasuredColumn => c !== undefined);
    const spanCols = targets.length > 0 ? targets : this.cols.columns;
    let x1 = spanCols.length > 0 ? Math.min(...spanCols.map((c) => c.x)) : 0;
    let x2 =
      spanCols.length > 0
        ? Math.max(...spanCols.map((c) => c.x + c.width))
        : mFallbackWidth(this.m);

    const coreFrame = this.coreFrames?.frames.get(stmt.ast);
    x1 = coreFrame?.x1 ?? x1;
    x2 = coreFrame?.x2 ?? x2;
    const { tabBox, tabW, tabH } = this.measureTab('ref');
    const labelBox = measureText(stmt.label, this.fonts.main, this.ctx);
    const minW = Math.max(tabW + this.m.refPadX, labelBox.width + 2 * this.m.refPadX);
    if (x2 - x1 < minW) {
      const extra = snap((minW - (x2 - x1)) / 2, this.m.cells);
      x1 -= extra;
      x2 += extra;
    }

    const height =
      this.row?.height ??
      snap(Math.max(this.m.refHeight, tabH + labelBox.height + this.m.refGapY), this.m.cells);
    const topY = snap(this.y, this.m.cells);
    const rect: Rect = { x: x1, y: topY, width: x2 - x1, height };
    const tabRect: Rect = { x: x1, y: topY, width: tabW, height: tabH };
    const drawCoreRef = !this.m.cells && !stmt.explicitLabel;
    if (drawCoreRef) {
      const reference = `ref(${[stmt.label, ...stmt.participants].join(',')})`;
      const number = this.m.showSequenceNumbers ? this.sequencePath : undefined;
      this.fragments.push({
        ast: stmt.ast,
        fragment: 'ref',
        depth: this.openFrames.length,
        rect,
        headerY: topY + 1,
        tabRect,
        tabBox,
        tabLabel: 'ref',
        guardCondition: reference,
        sections: [],
        ...(number !== undefined
          ? {
              number,
              numberWidth:
                Math.ceil(coreTextWidth(number, this.fonts.small, this.ctx, 'svg') * 64) / 64,
            }
          : {}),
      });
    }
    this.refs.push({
      ast: stmt.ast,
      participants: stmt.participants,
      rect,
      tabRect,
      tabBox,
      labelBox,
      label: stmt.label,
    });
    this.expandFrames(rect.x, rect.x + rect.width);
    this.y = topY + height + this.m.refGapY;
  }

  private placeDivider(stmt: ZenumlDivider): void {
    const labelBox = measureText(stmt.label, this.fonts.bold, this.ctx);
    if (this.row) {
      // Core builds dividers from the raw column span before frame expansion.
      const first = this.cols.columns[0]!;
      const last = this.cols.columns.at(-1)!;
      const x1 = first.centerX - (first.slotWidth ?? first.width) / 2;
      const right = last.centerX + (last.slotWidth ?? last.width) / 2;
      const x2 = Math.max(x1 + 200, right);
      const y = this.y + this.row.height / 2;
      const label = resolveEmoji(stmt.label);
      const width = coreTextWidth(label, this.fonts.bold, this.ctx, 'svg');
      this.dividers.push({
        ast: stmt.ast,
        label,
        x1,
        x2,
        y,
        labelBox: { ...labelBox, width },
        labelRect: { x: (x1 + x2 - width - 18) / 2, y: y - 14, width: width + 18, height: 28 },
      });
      return;
    }
    const boxW = snap(labelBox.width + 2 * this.m.dividerPadX, this.m.cells);
    const boxH = snap(labelBox.height + 2 * this.m.dividerPadY, this.m.cells);
    const firstCol = this.cols.columns[0];
    const lastCol = this.cols.columns[this.cols.columns.length - 1];
    const baseX1 = firstCol ? firstCol.x : 0;
    const baseX2 = lastCol ? lastCol.x + lastCol.width : Math.max(boxW, mFallbackWidth(this.m));
    const cx = (baseX1 + baseX2) / 2;
    const x1 = Math.min(baseX1, cx - boxW / 2 - this.m.dividerPadX);
    const x2 = Math.max(baseX2, cx + boxW / 2 + this.m.dividerPadX);
    const topY = snap(this.y, this.m.cells);
    const midY = topY + half(boxH, this.m.cells);
    const labelRect: Rect = {
      x: cx - boxW / 2,
      y: topY,
      width: boxW,
      height: boxH,
    };
    this.dividers.push({
      ast: stmt.ast,
      y: midY,
      x1,
      x2,
      labelRect,
      labelBox,
      label: stmt.label,
    });
    this.expandFrames(x1, x2);
    this.y = topY + boxH + this.m.dividerGapY;
  }

  // Expose activeDepth check helper to keep TypeScript happy without dead code.
  hasActiveCalls(): boolean {
    for (const key of this.actStacks.keys()) {
      if (this.activeDepth(key) > 0) return true;
    }
    return false;
  }
}

function mFallbackWidth(m: ZenumlMetrics): number {
  return Math.max(m.participantMinWidth, m.emptyWidth);
}

/** Lays out every statement row top-to-bottom starting at `startY`. */
export function layoutRows(
  statements: readonly ZenumlStatement[],
  cols: ColumnLayoutResult,
  fonts: ZenumlFonts,
  m: ZenumlMetrics,
  ctx: ZenumlLayoutContext,
  placement: RowPlacement
): RowLayoutResult {
  const walker = new RowWalker(cols, fonts, m, ctx, statements, placement);
  walker.walk(statements);
  return {
    messages: walker.messages,
    activations: walker.activations,
    comments: walker.comments,
    fragments: walker.fragments,
    refs: walker.refs,
    dividers: walker.dividers,
    createdY: walker.createdY,
    endY: walker.endY,
    ...(walker.coreFrames ? { coreBorders: walker.coreFrames } : {}),
    ...(walker.coreHeight !== undefined ? { coreHeight: walker.coreHeight } : {}),
  };
}
