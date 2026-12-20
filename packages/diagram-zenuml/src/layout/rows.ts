/** Lay out control-flow frames, references, dividers and creation rows. */
import { resolveEmoji } from '../emoji.ts';
import type {
  ZenumlAsyncMessage,
  ZenumlCreateMessage,
  ZenumlDivider,
  ZenumlFragment,
  ZenumlRef,
  ZenumlReturnMessage,
  ZenumlStatement,
} from '../model.ts';
import type { ColumnLayoutResult, MeasuredColumn } from './columns.ts';
import {
  coreTextWidth,
  formatCreateLabel,
  half,
  measureCoreComment,
  measureText,
  measureFragmentText,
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
import {
  DIVIDER_PADDING_X,
  DIVIDER_BOX_HEIGHT,
  FRAME_STROKE,
  CORE_STATEMENT_MARGIN,
  CORE_FRAGMENT_HEADER,
  CORE_FRAGMENT_GUARD,
  CORE_FRAGMENT_SECTION_SEPARATOR,
  CORE_TRY_SECTION_LABEL,
  CORE_FRAGMENT_BOTTOM,
  CORE_FRAME_HEADER,
  REF_BODY_PADDING,
  type ZenumlMetrics,
} from './metrics.ts';
import {
  fragmentTabRect,
  measureFragmentTabLabel,
  refBodyOffset,
  sectionTabTitle,
} from './frame-tab.ts';
import type {
  ActivationLayout,
  CommentLayout,
  DividerLayout,
  FragmentLayout,
  FragmentSectionLayout,
  MessageLayout,
  Rect,
  RefLayout,
  RowPlacement,
} from './types.ts';

import { MessageRows, type OpenFrame } from './message-rows.ts';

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

class RowWalker extends MessageRows {
  private placeCreatedBox(stmt: ZenumlCreateMessage, toCol: MeasuredColumn): number {
    if (this.row && this.core) {
      const top = Math.max(CORE_FRAME_HEADER + 28, this.rowTop(this.row) + this.row.commentHeight);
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

  protected placeCreate(stmt: ZenumlCreateMessage): void {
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

  protected placeAsync(stmt: ZenumlAsyncMessage): void {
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

  protected placeReturn(stmt: ZenumlReturnMessage): void {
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
    previousY: number,
    preserveBareCatch: boolean
  ): FragmentSectionLayout {
    if (!this.m.cells) this.y += CORE_FRAGMENT_SECTION_SEPARATOR;
    const first = sec.statements[0];
    const row = first && this.core?.byAst.get(first.ast);
    const guardHeight = kind === 'try' ? CORE_TRY_SECTION_LABEL : CORE_FRAGMENT_GUARD;
    const fallbackY = this.m.cells
      ? snap(this.y, true)
      : Math.max(previousY + guardHeight + CORE_FRAGMENT_SECTION_SEPARATOR, this.y - 1);
    const emptyY = preserveBareCatch ? previousY : fallbackY;
    const divY = row ? this.rowTop(row) - guardHeight - 17 : emptyY;
    const secText = formatGuardLabel(sec.kind, sec.label, false);
    const secBox = secText
      ? measureText(secText, this.fonts.small, this.ctx, Infinity, undefined, false)
      : undefined;
    const cellHeight = Math.max(
      this.m.fragmentSectionHeaderH,
      (secBox?.height ?? 0) + this.m.fragmentSectionGapY
    );
    this.y = divY + (this.m.cells ? cellHeight : guardHeight);
    return this.fragmentDividerLabel(sec, kind, divY, secText, secBox);
  }

  private fragmentDividerLabel(
    sec: ZenumlFragment['sections'][number],
    kind: ZenumlFragment['fragment'],
    divY: number,
    secText: string | undefined,
    secBox: ReturnType<typeof measureText> | undefined
  ): FragmentSectionLayout {
    const condition = resolveEmoji(sec.label ?? '');
    const sectionFont = kind === 'try' ? this.fonts.bold : this.fonts.small;
    const keyword = this.m.cells ? undefined : measureFragmentText(sec.kind, sectionFont, this.ctx);
    const conditionWidth =
      kind === 'try' && keyword
        ? coreTextWidth(condition, this.fonts.bold, this.ctx, 'svg')
        : undefined;
    return {
      ...(sec.ast !== undefined ? { ast: sec.ast } : {}),
      kind: sec.kind,
      y: divY,
      ...(keyword === undefined ? {} : { keyword, condition }),
      ...(conditionWidth === undefined ? {} : { conditionWidth }),
      ...(secText !== undefined ? { label: secText } : {}),
      ...(secBox !== undefined ? { labelBox: secBox } : {}),
    };
  }

  private preserveBareCatch(
    stmt: ZenumlFragment,
    section: ZenumlFragment['sections'][number]
  ): boolean {
    return (
      !this.m.cells &&
      stmt.sections.length === 2 &&
      section.missingOpener === true &&
      section.kind === 'catch' &&
      section.label === undefined
    );
  }

  private walkFragmentSection(
    section: ZenumlFragment['sections'][number],
    offset: number,
    parallel: boolean
  ): void {
    if (!this.m.cells && section.statements.length > 0) this.y += CORE_STATEMENT_MARGIN;
    this.walk(section.statements, offset, parallel);
  }

  private walkFragmentSections(stmt: ZenumlFragment, topY: number): FragmentSectionLayout[] {
    const sections: FragmentSectionLayout[] = [];
    let offset = 0;
    const parallel = !this.m.cells && stmt.fragment === 'par';
    for (let i = 0; i < stmt.sections.length; i++) {
      const sec = stmt.sections[i]!;
      if (i > 0) {
        sections.push(
          this.placeFragmentDivider(
            sec,
            stmt.fragment,
            sections.at(-1)?.y ?? topY,
            this.preserveBareCatch(stmt, sec)
          )
        );
      }
      this.walkFragmentSection(sec, offset, parallel);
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
      if (row) sections.push({ kind: 'par', y: this.rowTop(row) - 1, contentInsetLeft });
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
    const customTitle =
      !this.m.cells && stmt.fragment === 'section' && stmt.label
        ? sectionTabTitle(stmt.label)
        : undefined;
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

  private fragmentHeaderHeight(
    stmt: ZenumlFragment,
    heading: ReturnType<RowWalker['fragmentHeading']>,
    commentHeight: number
  ): number {
    if (this.m.cells) return Math.max(heading.tabH, heading.guardH) + this.m.fragmentPadTop;
    const primaryGuard = stmt.fragment === 'alt' || Boolean(heading.guardLabel);
    return CORE_FRAGMENT_HEADER + commentHeight + (primaryGuard ? CORE_FRAGMENT_GUARD : 0);
  }

  private fragmentBottom(topY: number, heading: ReturnType<RowWalker['fragmentHeading']>): number {
    if (!this.m.cells) return this.coreFragmentBottom();
    const min =
      topY +
      Math.max(heading.tabH, heading.guardH) +
      this.m.fragmentPadTop +
      this.m.fragmentPadBottom;
    return snap(Math.max(this.y + this.m.fragmentPadBottom, min), true);
  }

  private coreFragmentBottom(): number {
    const row = this.row;
    if (!row) return this.y + CORE_FRAGMENT_BOTTOM;
    return this.rowTop(row) + row.height + (this.debt.get('inner:' + row.key) ?? 0);
  }

  private fitFragment(
    stmt: ZenumlFragment,
    frame: OpenFrame,
    heading: ReturnType<RowWalker['fragmentHeading']>,
    sections: FragmentSectionLayout[],
    commentHeight: number
  ): [number, number] {
    const [left, right] = this.fragmentHorizontalSpan(
      frame,
      frame.depth,
      heading.tabW,
      heading.guardBox?.width ?? 0,
      sections
    );
    const core = this.coreFrames?.frames.get(stmt.ast);
    if (!core)
      return [
        left,
        Math.max(right, frame.contentRight, this.fragmentCommentRight(stmt, left, commentHeight)),
      ];
    if (sections.length === 0)
      this.addCoreParallelSeparators(stmt, sections, core.contentInsetLeft);
    const x2 = Math.max(
      core.x2,
      frame.contentRight,
      this.fragmentCommentRight(stmt, core.x1, commentHeight)
    );
    if (x2 > core.x2) this.reserveFrameRight(x2 + this.m.fragmentNestStepX);
    return [core.x1, x2];
  }

  private fragmentCommentRight(stmt: ZenumlFragment, x: number, height: number): number {
    if (!stmt.comment || !height) return -Infinity;
    return x + 5 + measureCoreComment(stmt.comment, this.fonts.bold, this.ctx).width;
  }

  protected placeFragment(stmt: ZenumlFragment): void {
    const depth = this.openFrames.length;
    const topY = snap(this.y, this.m.cells);
    const commentHeight = this.row?.commentHeight ?? 0;
    const heading = this.fragmentHeading(stmt);
    const frame: OpenFrame = {
      depth,
      minX: Infinity,
      maxX: -Infinity,
      hasContent: false,
      bounds: this.coreFrames?.frames.get(stmt.ast),
      contentRight: -Infinity,
    };
    this.openFrames.push(frame);
    this.y = topY + this.fragmentHeaderHeight(stmt, heading, commentHeight);
    const sections = this.walkFragmentSections(stmt, topY);
    this.openFrames.pop();
    const [x1, x2] = this.fitFragment(stmt, frame, heading, sections, commentHeight);
    const bottomY = this.fragmentBottom(topY, heading);
    const rect: Rect = { x: x1, y: topY, width: x2 - x1, height: bottomY - topY };
    const tabRect: Rect = { x: x1, y: topY, width: heading.tabW, height: heading.tabH };
    this.placeCoreFragmentComment(stmt, x1, topY, commentHeight);
    this.recordFragment(stmt, { ...heading, depth, rect, tabRect, topY, commentHeight, sections });
    this.expandFrames(x1, x2);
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
    const guardHeading =
      !this.m.cells && guard.guardKeyword
        ? measureFragmentText(guard.guardKeyword, this.fonts.small, this.ctx)
        : undefined;
    const numbering = number === undefined ? {} : { number, numberWidth };
    const svgTabLabel = this.m.cells
      ? undefined
      : measureFragmentTabLabel(title, this.fonts, this.ctx);
    const svgTab = svgTabLabel
      ? fragmentTabRect(
          { x: rect.x + 1, y: topY + 1 + commentHeight },
          svgTabLabel.width,
          number,
          numberWidth
        )
      : undefined;
    this.fragments.push({
      ast: stmt.ast,
      ...numbering,
      fragment: stmt.fragment,
      depth,
      rect,
      tabRect: svgTab ?? tabRect,
      ...(svgTab && svgTabLabel ? { headerY: svgTab.y, svgTabLabel } : {}),
      ...title,
      tabBox,
      ...buildFragmentGuardFields(
        guardLabel,
        guardBox,
        this.m.cells ? tabRect : svgTab!,
        topY,
        this.m
      ),
      ...(guard.guardCondition === undefined ? {} : { guardCondition: guard.guardCondition }),
      ...(guardHeading === undefined ? {} : { guardHeading }),
      sections: positionFragmentSections(sections, rect.x, this.m),
    });
  }

  private refSpan(stmt: ZenumlRef): { x1: number; x2: number } {
    const coreFrame = this.coreFrames?.frames.get(stmt.ast);
    if (coreFrame) return { x1: coreFrame.x1, x2: coreFrame.x2 };

    const targets = stmt.participants
      .map((id) => this.cols.byId.get(id))
      .filter((c): c is MeasuredColumn => c !== undefined);
    const columns = targets.length > 0 ? targets : this.cols.columns;
    if (columns.length === 0) return { x1: 0, x2: mFallbackWidth(this.m) };
    return {
      x1: Math.min(...columns.map((c) => c.x)),
      x2: Math.max(...columns.map((c) => c.x + c.width)),
    };
  }

  private fitRefSpan(stmt: ZenumlRef, minWidth: number): { x1: number; x2: number } {
    const { x1, x2 } = this.refSpan(stmt);
    const width = x2 - x1;
    if (width >= minWidth) return { x1, x2 };
    if (!this.m.cells) return { x1, x2: x1 + minWidth };
    const extra = snap((minWidth - width) / 2, this.m.cells);
    return { x1: x1 - extra, x2: x2 + extra };
  }

  protected placeRef(stmt: ZenumlRef): void {
    const { tabBox, tabW, tabH } = this.measureTab('ref');
    const labelBox = measureText(
      stmt.label,
      this.m.cells ? this.fonts.main : this.fonts.title,
      this.ctx,
      Infinity,
      undefined,
      false
    );
    const number = !this.m.cells && this.m.showSequenceNumbers ? this.sequencePath : undefined;
    const numberWidth =
      number === undefined
        ? 0
        : Math.ceil(coreTextWidth(number, this.fonts.small, this.ctx, 'svg') * 64) / 64;
    const heading = { tabLabel: 'ref', ...(number === undefined ? {} : { number, numberWidth }) };
    const svgTabLabel = measureFragmentTabLabel(heading, this.fonts, this.ctx);
    const svgTab = fragmentTabRect({ x: 0, y: 0 }, svgTabLabel.width, number, numberWidth);
    const inset = this.coreFrames?.frames.get(stmt.ast)?.contentInsetLeft ?? 0;
    // The shifted center still needs padding on the tighter side of the frame.
    const bodyPadding = this.m.cells
      ? 2 * this.m.refPadX
      : 2 * (Math.abs(refBodyOffset(inset)) + REF_BODY_PADDING);
    const minW = Math.max(
      this.m.cells ? tabW + this.m.refPadX : Math.ceil(svgTab.width) + 22,
      labelBox.width + bodyPadding
    );
    const { x1, x2 } = this.fitRefSpan(stmt, minW);

    const height = this.row
      ? this.row.height - this.row.commentHeight
      : snap(Math.max(this.m.refHeight, tabH + labelBox.height + this.m.refGapY), this.m.cells);
    const topY = snap(this.y, this.m.cells);
    const rect: Rect = { x: x1, y: topY, width: x2 - x1, height };
    const tabRect: Rect = this.m.cells
      ? { x: x1, y: topY, width: tabW, height: tabH }
      : { ...svgTab, x: x1 + 1, y: topY + 1 };
    if (!this.m.cells) {
      this.fragments.push({
        ast: stmt.ast,
        fragment: 'ref',
        depth: this.openFrames.length,
        rect,
        tabRect,
        tabBox,
        ...heading,
        svgTabLabel,
        refTitle: labelBox,
        refContentInset: inset,
        sections: [],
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

  private coreDividerSpan(labelWidth: number): { x1: number; x2: number } {
    const first = this.cols.columns[0]!;
    const last = this.cols.columns.at(-1)!;
    const frame = this.openFrames.at(-1)?.bounds;
    const x1 = frame
      ? frame.x1 + FRAME_STROKE
      : first.centerX - (first.slotWidth ?? first.width) / 2;
    const right = frame
      ? frame.x2 - FRAME_STROKE
      : Math.max(x1 + 200, last.centerX + (last.slotWidth ?? last.width) / 2);
    const x2 = Math.max(x1 + labelWidth + 2 * FRAME_STROKE, right);
    // A divider belongs to its innermost frame. Give every containing frame
    // enough room when a long label widens that frame.
    if (frame) this.reserveFrameRight(x2 + FRAME_STROKE);
    return { x1, x2 };
  }

  protected placeDivider(stmt: ZenumlDivider): void {
    const labelBox = measureText(stmt.label, this.fonts.bold, this.ctx);
    if (this.row) {
      const y = this.y + (this.row.height - this.row.commentHeight) / 2;
      const label = resolveEmoji(stmt.label);
      const width = coreTextWidth(label, this.fonts.bold, this.ctx, 'svg');
      const boxWidth = width + 2 * (DIVIDER_PADDING_X + FRAME_STROKE);
      const { x1, x2 } = this.coreDividerSpan(boxWidth);
      this.dividers.push({
        ast: stmt.ast,
        label,
        x1,
        x2,
        y,
        labelBox: { ...labelBox, width },
        labelRect: {
          x: (x1 + x2 - boxWidth) / 2,
          y: y - DIVIDER_BOX_HEIGHT / 2,
          width: boxWidth,
          height: DIVIDER_BOX_HEIGHT,
        },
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
