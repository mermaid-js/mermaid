/**
 * Vertical statement walker for ZenUML layout: messages, nested activations, mid-diagram
 * participant creation, comments, control-flow fragments, refs, dividers, and implicit
 * assignment returns.
 */
import type { AstId } from '@mermaid-js/core/parser-kit';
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
  formatCreateLabel,
  formatSyncLabel,
  half,
  measureText,
  snap,
  type ZenumlFonts,
  type ZenumlLayoutContext,
} from './measure.ts';
import { resolveEmoji } from '../emoji.ts';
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
} from './types.ts';

interface OpenActivation {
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
}

function formatGuardLabel(
  kind: string,
  written: string | undefined,
  isFirst: boolean
): string | undefined {
  const label = written === undefined ? undefined : resolveEmoji(written);
  if (isFirst) return label ? `[${label}]` : undefined;
  if (label) return `[${kind} ${label}]`;
  return `[${kind}]`;
}

class RowWalker {
  readonly messages: MessageLayout[] = [];
  readonly activations: ActivationLayout[] = [];
  readonly comments: CommentLayout[] = [];
  readonly fragments: FragmentLayout[] = [];
  readonly refs: RefLayout[] = [];
  readonly dividers: DividerLayout[] = [];
  readonly createdY = new Map<string, number>();

  private y: number;
  private seqNo = 0;
  private sequencePath = '';
  private readonly actStacks = new Map<string, OpenActivation[]>();
  private readonly openFrames: OpenFrame[] = [];

  constructor(
    private readonly cols: ColumnLayoutResult,
    private readonly fonts: ZenumlFonts,
    private readonly m: ZenumlMetrics,
    private readonly ctx: ZenumlLayoutContext,
    startY: number
  ) {
    this.y = startY;
  }

  get endY(): number {
    return this.y;
  }

  walk(statements: readonly ZenumlStatement[], offset = 0): void {
    const parent = this.sequencePath;
    const prefix = parent ? parent + '.' : '';
    for (const [index, stmt] of statements.entries()) {
      this.sequencePath = prefix + (offset + index + 1);
      this.walkOne(stmt);
    }
    this.sequencePath = parent;
  }

  private walkOne(stmt: ZenumlStatement): void {
    if (stmt.comment !== undefined && stmt.comment !== '') {
      this.placeComment(stmt);
    }
    this.dispatchStatement(stmt);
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
    startY: number
  ): OpenActivation | undefined {
    const col = this.cols.byId.get(participant);
    if (!col) return undefined;
    const stack = this.actStacks.get(participant) ?? [];
    const depth = stack.length;
    const x = col.centerX - Math.floor(this.m.activationWidth / 2) + depth * this.m.activationStepX;
    const bar: OpenActivation = { participant, depth, ast, x, startY };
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
    },
    labelBox: ReturnType<typeof measureText>,
    sequenceNumber: number | undefined
  ): MessageLayout {
    const sequenceBadge = this.measureSequenceBadge(coords, opts.returnOrdinal);
    const msg: MessageLayout = {
      kind: opts.kind,
      ast: opts.ast,
      from: opts.from,
      to: opts.to,
      fromX: coords.fromX,
      toX: coords.toX,
      y: coords.y,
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
    coords: Pick<MessageLayout, 'fromX' | 'toX' | 'y' | 'selfLoop'>,
    returnOrdinal?: number
  ): MessageLayout['sequenceBadge'] {
    if (this.m.cells || !this.m.showSequenceNumbers) return undefined;
    const ref =
      returnOrdinal === undefined ? this.sequencePath : this.sequencePath + '.' + returnOrdinal;
    const box = measureText(ref, this.fonts.small, this.ctx);
    const width = box.width + 8;
    const right = Math.min(coords.fromX, coords.toX) - 4;
    return { box, rect: { x: right - width, y: coords.y - 15.5, width, height: 16 } };
  }

  private emitMessage(opts: {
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

    if (opts.from === opts.to) {
      return this.emitSelfMessage(opts, labelBox, sequenceNumber);
    }

    const fromCol = this.cols.byId.get(opts.from);
    const toCol = this.cols.byId.get(opts.to);
    const { fromX, toX } = this.resolveMessageEndpoints(opts, fromCol, toCol);
    const labelHeight = this.m.cells ? labelBox.height : 15 * labelBox.lines.length;
    const msgY = snap(this.y + labelHeight + this.m.messageLabelGap, this.m.cells);
    const direction = Math.sign(toX - fromX);
    const labelX = (fromX + toX) / 2 + (this.m.cells ? 0 : 0.5 - direction * 3.5);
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
    const startX = this.anchorX(opts.from, 'right');
    const msgY = snap(this.y + labelBox.height + this.m.messageLabelGap, this.m.cells);
    const right = snap(startX + this.m.selfLoopReach, this.m.cells);
    const bottom = snap(msgY + this.m.selfLoopDrop, this.m.cells);
    const labelX = startX + Math.max(this.m.selfLoopReach / 2, labelBox.width / 2);
    const labelY = msgY - this.m.messageLabelGap - labelBox.height / 2;
    const msg = this.recordMessage(
      opts,
      { fromX: startX, toX: startX, y: msgY, labelX, labelY, selfLoop: { right, bottom } },
      labelBox,
      sequenceNumber
    );
    this.expandFrames(startX, Math.max(right, labelX + labelBox.width / 2));
    this.y = bottom + this.m.selfLoopAfterGap;
    return msg;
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
    const hasNested = stmt.statements.length > 0;
    const needsBar = alwaysActivate || hasNested || stmt.assignee !== undefined;
    const top = !this.m.cells && stmt.kind === 'sync' ? barStart - 1.5 : barStart;
    const bar = needsBar ? this.pushActivation(stmt.to, stmt.ast, top) : undefined;
    if (hasNested) {
      this.walk(stmt.statements);
    } else if (alwaysActivate || bar) {
      this.y = Math.max(this.y, barStart + this.m.activationMinHeight);
    }
    this.finishCallActivation(stmt, bar, barStart, alwaysActivate);
  }

  private placeSync(stmt: ZenumlSyncMessage): void {
    const msg = this.emitMessage({
      kind: 'sync',
      ast: stmt.ast,
      from: stmt.from,
      to: stmt.to,
      label: formatSyncLabel(stmt),
      dashed: false,
      arrowHead: 'filled',
    });
    const barStart = msg.selfLoop ? msg.selfLoop.bottom : msg.y;
    this.runCallBody(stmt, barStart, true);
  }

  private placeCreatedBox(stmt: ZenumlCreateMessage, toCol: MeasuredColumn): number {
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

  private placeFragmentDivider(sec: ZenumlFragment['sections'][number]): FragmentSectionLayout {
    const divY = snap(this.y, this.m.cells);
    const secText = formatGuardLabel(sec.kind, sec.label, false);
    const secBox = secText
      ? measureText(secText, this.fonts.small, this.ctx, Infinity, undefined, false)
      : undefined;
    this.y =
      divY +
      Math.max(this.m.fragmentSectionHeaderH, (secBox?.height ?? 0) + this.m.fragmentSectionGapY);
    return {
      ...(sec.ast !== undefined ? { ast: sec.ast } : {}),
      kind: sec.kind,
      y: divY,
      ...(secText !== undefined ? { label: secText } : {}),
      ...(secBox !== undefined ? { labelBox: secBox } : {}),
    };
  }

  private walkFragmentSections(stmt: ZenumlFragment): FragmentSectionLayout[] {
    const sections: FragmentSectionLayout[] = [];
    let offset = 0;
    for (let i = 0; i < stmt.sections.length; i++) {
      const sec = stmt.sections[i]!;
      if (i > 0) sections.push(this.placeFragmentDivider(sec));
      this.walk(sec.statements, offset);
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

  private measureFragmentGuard(stmt: ZenumlFragment): {
    readonly guardLabel?: string;
    readonly guardBox?: ReturnType<typeof measureText>;
    readonly guardH: number;
  } {
    const firstSection = stmt.sections[0];
    const guardLabel = formatGuardLabel(
      firstSection?.kind ?? stmt.fragment,
      firstSection?.label ?? stmt.label,
      true
    );
    if (!guardLabel) return { guardH: 0 };
    const guardBox = measureText(
      guardLabel,
      this.fonts.small,
      this.ctx,
      Infinity,
      undefined,
      false
    );
    const guardH = guardBox.height + (this.m.cells ? 1 : 6);
    return { guardLabel, guardBox, guardH };
  }

  private positionFragmentSections(
    sections: readonly FragmentSectionLayout[],
    x1: number
  ): FragmentSectionLayout[] {
    return sections.map((s) =>
      s.labelBox
        ? {
            ...s,
            labelX: x1 + this.m.fragmentTabPadX + s.labelBox.width / 2,
            labelY: s.y + this.m.fragmentSectionHeaderH / 2,
          }
        : s
    );
  }

  private buildFragmentGuardFields(
    guardLabel: string | undefined,
    guardBox: ReturnType<typeof measureText> | undefined,
    tabRect: Rect,
    topY: number
  ): Partial<FragmentLayout> {
    if (!guardLabel || !guardBox) return {};
    return {
      guardLabel,
      guardBox,
      guardX: tabRect.x + tabRect.width + this.m.fragmentGuardGapX + guardBox.width / 2,
      guardY: topY + tabRect.height / 2,
    };
  }

  private placeFragment(stmt: ZenumlFragment): void {
    const depth = this.openFrames.length;
    const topY = snap(this.y, this.m.cells);
    const tabLabel = stmt.fragment;
    const { tabBox, tabW, tabH } = this.measureTab(tabLabel);
    const { guardLabel, guardBox, guardH } = this.measureFragmentGuard(stmt);

    const frame: OpenFrame = { depth, minX: Infinity, maxX: -Infinity, hasContent: false };
    this.openFrames.push(frame);
    const headerH = Math.max(tabH, guardH);
    this.y = topY + headerH + this.m.fragmentPadTop;
    const sections = this.walkFragmentSections(stmt);
    this.openFrames.pop();

    const [x1, x2] = this.fragmentHorizontalSpan(
      frame,
      depth,
      tabW,
      guardBox?.width ?? 0,
      sections
    );
    const minBottomY = topY + headerH + this.m.fragmentPadTop + this.m.fragmentPadBottom;
    const bottomY = snap(Math.max(this.y + this.m.fragmentPadBottom, minBottomY), this.m.cells);
    const rect: Rect = { x: x1, y: topY, width: x2 - x1, height: bottomY - topY };
    const tabRect: Rect = { x: x1, y: topY, width: tabW, height: tabH };

    this.fragments.push({
      ast: stmt.ast,
      fragment: stmt.fragment,
      depth,
      rect,
      tabRect,
      tabLabel,
      tabBox,
      ...this.buildFragmentGuardFields(guardLabel, guardBox, tabRect, topY),
      sections: this.positionFragmentSections(sections, x1),
    });

    this.expandFrames(rect.x, rect.x + rect.width);
    this.y = bottomY + this.m.fragmentAfterGap;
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

    const { tabBox, tabW, tabH } = this.measureTab('ref');
    const labelBox = measureText(stmt.label, this.fonts.main, this.ctx);
    const minW = Math.max(tabW + this.m.refPadX, labelBox.width + 2 * this.m.refPadX);
    if (x2 - x1 < minW) {
      const extra = snap((minW - (x2 - x1)) / 2, this.m.cells);
      x1 -= extra;
      x2 += extra;
    }

    const height = snap(
      Math.max(this.m.refHeight, tabH + labelBox.height + this.m.refGapY),
      this.m.cells
    );
    const topY = snap(this.y, this.m.cells);
    const rect: Rect = { x: x1, y: topY, width: x2 - x1, height };
    const tabRect: Rect = { x: x1, y: topY, width: tabW, height: tabH };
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
  startY: number
): RowLayoutResult {
  const walker = new RowWalker(cols, fonts, m, ctx, startY);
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
  };
}
