/** Walk message rows and track nested activation and sequence state. */
import type { AstId } from '@mermaid-js/core/parser-kit';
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
import { measureCoreFrames } from './core-frame.ts';
import {
  coreMessageHeight,
  isCollapsedCoreReturn,
  layoutCoreVertical,
  type CoreRow,
  type CoreVerticalLayout,
} from './core-vertical.ts';
import { computeReturnDebt } from './core-return-debt.ts';
import { coreCommentPosition } from './core-comment.ts';
import { coreReturnEndpoints } from './core-return.ts';
import type { ColumnLayoutResult, MeasuredColumn } from './columns.ts';
import {
  assignmentReturn,
  coreTextWidth,
  formatSyncLabel,
  half,
  measureCoreComment,
  measureText,
  snap,
  type ZenumlFonts,
  type ZenumlLayoutContext,
} from './measure.ts';
import {
  CORE_STATEMENT_MARGIN,
  CORE_OCCURRENCE_BORDER_BOTTOM,
  CORE_REF_HEIGHT,
  CORE_FRAME_HEADER,
  COMMENT_LINE_HEIGHT,
  CORE_SELF_CALL,
  CORE_PARTICIPANT_INSET_TOP,
  type ZenumlMetrics,
} from './metrics.ts';
import type {
  ActivationLayout,
  CommentLayout,
  DividerLayout,
  FragmentLayout,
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

export interface OpenFrame {
  readonly depth: number;
  minX: number;
  maxX: number;
  hasContent: boolean;
  readonly coreLeft?: number;
  contentRight: number;
}

export abstract class MessageRows {
  readonly messages: MessageLayout[] = [];
  readonly activations: ActivationLayout[] = [];
  readonly comments: CommentLayout[] = [];
  readonly fragments: FragmentLayout[] = [];
  readonly refs: RefLayout[] = [];
  readonly dividers: DividerLayout[] = [];
  readonly createdY = new Map<string, number>();

  protected y: number;
  protected row: CoreRow | undefined;
  protected readonly core: CoreVerticalLayout | undefined;
  private readonly coreHeaderShift: number;
  protected readonly debt: ReadonlyMap<string, number>;
  readonly coreFrames: ReturnType<typeof measureCoreFrames> | undefined;

  private seqNo = 0;
  protected sequencePath = '';
  private readonly actStacks = new Map<string, OpenActivation[]>();
  protected readonly openFrames: OpenFrame[] = [];

  constructor(
    protected readonly cols: ColumnLayoutResult,
    protected readonly fonts: ZenumlFonts,
    protected readonly m: ZenumlMetrics,
    protected readonly ctx: ZenumlLayoutContext,
    statements: readonly ZenumlStatement[],
    placement: RowPlacement
  ) {
    this.y = placement.startY;
    this.coreHeaderShift = Math.max(
      0,
      placement.startY - (CORE_FRAME_HEADER + 56 + CORE_STATEMENT_MARGIN)
    );
    this.core = m.cells
      ? undefined
      : layoutCoreVertical(
          statements,
          (stmt) =>
            stmt.comment
              ? Math.max(1, measureCoreComment(stmt.comment, fonts.bold, ctx).lines.length) *
                COMMENT_LINE_HEIGHT
              : 0,
          (stmt) =>
            Math.max(CORE_REF_HEIGHT, 54 + measureText(stmt.label, fonts.title, ctx).height),
          placement.emptyAfter
        );
    this.debt = this.core ? computeReturnDebt(this.core.rows, 16, ctx.spend) : new Map();
    this.coreFrames = this.core ? measureCoreFrames(statements, cols, ctx.spend) : undefined;
  }

  get endY(): number {
    return this.y;
  }

  get coreHeight(): number | undefined {
    return this.core === undefined ? undefined : this.core.totalHeight + this.coreHeaderShift;
  }

  protected rowTop(row: CoreRow): number {
    return CORE_FRAME_HEADER + this.coreHeaderShift + row.top + (this.debt.get(row.key) ?? 0);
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
    if (row) {
      const fragmentGrowth = row.kind === 'fragment' ? (this.debt.get('inner:' + row.key) ?? 0) : 0;
      this.y = this.rowTop(row) + row.height + fragmentGrowth + CORE_STATEMENT_MARGIN;
    }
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

  protected expandFrames(x1: number, x2: number): void {
    const lo = Math.min(x1, x2);
    const hi = Math.max(x1, x2);
    for (const frame of this.openFrames) {
      frame.minX = Math.min(frame.minX, lo);
      frame.maxX = Math.max(frame.maxX, hi);
      frame.hasContent = true;
    }
  }

  protected reserveFrameRight(right: number): void {
    for (const frame of this.openFrames) frame.contentRight = Math.max(frame.contentRight, right);
  }

  protected activeDepth(participant: string): number {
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
    if (!this.m.cells) {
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

  private placeCoreComment(stmt: ZenumlStatement, text: string): void {
    const from = 'from' in stmt ? this.cols.byId.get(stmt.from) : this.commentAnchorColumn(stmt);
    const to = 'to' in stmt ? this.cols.byId.get(stmt.to) : undefined;
    const anchor = stmt.kind === 'create' && from && to && from.centerX > to.centerX ? to : from;
    const labelBox = measureCoreComment(text, this.fonts.bold, this.ctx);
    // A taller user-configured participant can extend into the default Core text band.
    const anchorBottom = CORE_FRAME_HEADER + CORE_PARTICIPANT_INSET_TOP + this.cols.headerHeight;
    const top = Math.max(this.y, anchorBottom);
    const placement = coreCommentPosition({
      top,
      anchorX: anchor?.centerX ?? 10,
      insideOccurrence: 'from' in stmt && this.activeDepth(stmt.from) > 0,
      occurrenceSide: Math.floor(this.m.activationWidth / 2),
      lineCount: Math.max(1, labelBox.lines.length),
    });
    const anchorDepth = anchor ? this.activeDepth(anchor.id) : 0;
    const rect = {
      x: placement.x + Math.max(0, anchorDepth - 1) * this.m.activationStepX,
      y: top,
      width: labelBox.width,
      height: placement.height,
    };
    this.reserveFrameRight(rect.x + rect.width + 4);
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

  protected nextSequenceNumber(implicitReturn?: boolean): number | undefined {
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
      return kind === 'async'
        ? this.anchorX(to, ltr ? 'left' : 'right')
        : toCol.centerX + direction * side + depth * side;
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

  protected recordMessage(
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
      readonly returnType?: string;
      readonly selfAssignment?: MessageLayout['selfAssignment'];
    },
    labelBox: ReturnType<typeof measureText>,
    sequenceNumber: number | undefined
  ): MessageLayout {
    const sequenceBadge = this.measureSequenceBadge(
      coords,
      labelBox.width,
      opts.kind,
      opts.returnOrdinal
    );
    const coreReturnBottomPad =
      opts.kind === 'return' && !opts.implicitReturn && isCollapsedCoreReturn(this.row)
        ? 45.5
        : undefined;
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
      ...(coords.returnType === undefined ? {} : { returnType: coords.returnType }),
      ...(coords.selfAssignment === undefined ? {} : { selfAssignment: coords.selfAssignment }),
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
    coords: Pick<MessageLayout, 'fromX' | 'toX' | 'y' | 'selfLoop' | 'coreSelfTop' | 'labelX'>,
    labelWidth: number,
    kind: MessageLayoutKind,
    returnOrdinal?: number
  ): MessageLayout['sequenceBadge'] {
    if (this.m.cells || !this.m.showSequenceNumbers) return undefined;
    const ref =
      returnOrdinal === undefined ? this.sequencePath : this.sequencePath + '.' + returnOrdinal;
    const width = this.ctx.measurer.width(ref, this.fonts.small, 0) + 8;
    const straight = !coords.selfLoop && kind !== 'return';
    const edge = Math.min(coords.fromX, coords.toX) - 4 + (straight || coords.selfLoop ? 1 : 0);
    // A starter label can be wider than the fixed span to the first lifeline.
    const right = Math.min(edge, coords.labelX - labelWidth / 2 - 3);
    let baseline = coords.y - 3.5;
    if (coords.coreSelfTop !== undefined) baseline = coords.coreSelfTop + 12;
    else if (kind === 'return') baseline = Math.floor(coords.y) - 3;
    else if (kind === 'create') baseline = coords.y - 3;
    return { text: ref, rect: { x: right - width, y: baseline - 12, width, height: 16 } };
  }

  protected emitMessage(opts: {
    readonly virtualStarter?: boolean;
    readonly assignee?: string;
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
    const sequenceNumber = this.nextSequenceNumber(opts.implicitReturn);
    const text =
      this.m.cells && sequenceNumber !== undefined
        ? `${sequenceNumber}. ${opts.label}`
        : opts.label;
    const labelBox = measureText(text, this.fonts.main, this.ctx, Infinity, 'edge');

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
    if (standardCall)
      return this.rowTop(row) + row.commentHeight + coreMessageHeight(kind, false) - 0.5;
    if (keywordReturn) {
      const commentOffset = row.commentHeight;
      return this.rowTop(row) + commentOffset + (isCollapsedCoreReturn(row) ? 16.5 : 15.5);
    }
    return snap(this.y + labelHeight + this.m.messageLabelGap, this.m.cells);
  }

  private emitSelfMessage(
    opts: {
      readonly assignee?: string;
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
    const coreTop = row ? this.rowTop(row) + row.commentHeight : undefined;
    const { msgY, right, bottom } = this.selfLoopGeometry(startX, coreTop, opts.kind, labelBox);
    const labelX =
      coreTop === undefined
        ? startX + Math.max(this.m.selfLoopReach / 2, labelBox.width / 2)
        : startX + 6 + labelBox.width / 2;
    const { labelBaseline } = CORE_SELF_CALL[opts.kind === 'async' ? 'async' : 'sync'];
    const labelY =
      coreTop === undefined
        ? msgY - this.m.messageLabelGap - labelBox.height / 2
        : Math.min(
            msgY - labelBox.height / 2,
            coreTop + labelBaseline - labelBox.baseline + labelBox.height / 2
          );
    const selfAssignment = this.selfAssignment(opts.assignee, startX);
    const measuredLabel = selfAssignment
      ? { ...labelBox, width: selfAssignment.signatureX - startX - 6 + labelBox.width }
      : labelBox;
    const msg = this.recordMessage(
      opts,
      {
        fromX: startX,
        toX: startX,
        y: msgY,
        labelX,
        labelY,
        selfLoop: { right, bottom },
        ...(selfAssignment ? { selfAssignment } : {}),
        ...(coreTop === undefined ? {} : { coreSelfTop: coreTop }),
      },
      measuredLabel,
      sequenceNumber
    );
    const labelRight =
      coreTop === undefined
        ? labelX + measuredLabel.width / 2
        : (selfAssignment?.signatureX ?? startX + 6) + labelBox.width;
    this.expandFrames(startX, Math.max(right, labelRight));
    this.y = bottom + this.m.selfLoopAfterGap;
    return msg;
  }

  private selfAssignment(name: string | undefined, fromX: number): MessageLayout['selfAssignment'] {
    if (name === undefined) return undefined;
    const width = (text: string): number => coreTextWidth(text, this.fonts.main, this.ctx, 'svg');
    const equalsX = fromX + 6 + width(name) + 4;
    return { name, equalsX, signatureX: equalsX + width('=') + 4 };
  }

  private selfLoopGeometry(
    startX: number,
    coreTop: number | undefined,
    kind: MessageLayoutKind,
    labelBox: ReturnType<typeof measureText>
  ): { msgY: number; right: number; bottom: number } {
    const { arrowTop } = CORE_SELF_CALL[kind === 'async' ? 'async' : 'sync'];
    const msgY =
      coreTop === undefined
        ? snap(this.y + labelBox.height + this.m.messageLabelGap, this.m.cells)
        : coreTop + arrowTop + 2;
    const right = snap(startX + this.m.selfLoopReach, this.m.cells);
    const coreDrop = arrowTop + 15;
    const bottom = snap(
      (coreTop ?? msgY) + (coreTop === undefined ? this.m.selfLoopDrop : coreDrop),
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

  protected runCallBody(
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
    const returnType = stmt.assigneeType;
    const direction = fromX > toX ? 1 : -1;
    const labelX = (fromX + toX) / 2 + direction * 3.5;
    const width = (text: string): number => coreTextWidth(text, this.fonts.main, this.ctx, 'svg');
    const typedWidth = returnType ? width(assignment) + width(':') + width(returnType) : 0;
    const wide = returnType !== undefined && typedWidth + 16 > Math.abs(toX - fromX) - 7;
    this.recordMessage(
      opts,
      {
        fromX,
        toX,
        y,
        labelX: wide
          ? Math.min(fromX, toX) + (direction > 0 ? 7 : 0) + (typedWidth + 16) / 2
          : labelX,
        ...(returnType === undefined ? {} : { returnType }),
        labelY: Math.min(y - labelBox.height / 2, y - 3 + labelBox.height / 2 - labelBox.baseline),
      },
      returnType ? { ...labelBox, width: typedWidth + 8 } : labelBox,
      undefined
    );
  }

  private placeSync(stmt: ZenumlSyncMessage): void {
    const showAssignment = !this.m.cells && stmt.assignee;
    const msg = this.emitMessage({
      kind: 'sync',
      ...(showAssignment
        ? { assignee: [stmt.assignee, stmt.assigneeType].filter(Boolean).join(':') }
        : {}),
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

  protected abstract placeCreate(stmt: ZenumlCreateMessage): void;
  protected abstract placeAsync(stmt: ZenumlAsyncMessage): void;
  protected abstract placeReturn(stmt: ZenumlReturnMessage): void;
  protected abstract placeFragment(stmt: ZenumlFragment): void;
  protected abstract placeRef(stmt: ZenumlRef): void;
  protected abstract placeDivider(stmt: ZenumlDivider): void;
}
