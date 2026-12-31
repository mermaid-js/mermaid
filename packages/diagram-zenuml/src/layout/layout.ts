/**
 * Custom layout engine for ZenUML sequence diagrams (`layoutKind: 'custom'`).
 * Produces a plain-data {@link ZenumlLayout} in either `px` (SVG) or `cell` (ASCII) units.
 */
import { DEFAULT_LIMITS, LimitError } from '@mermaid-js/core/limits';
import { RectUnion } from '@mermaid-js/shared/layout';
import { diagramFrameHeader, diagramTitleTab } from './frame-tab.ts';
import type { ZenumlModel } from '../model.ts';
import { projectCoreCompatibility } from './core-compatibility.ts';
import { coreContextWidth, measureCoreRightEdge } from './core-right-edge.ts';
import { coreGroupGeometry } from './core-group.ts';
import { layoutColumns, type ColumnLayoutResult, type MeasuredColumn } from './columns.ts';
import {
  measureText,
  snap,
  zenumlFonts,
  type ZenumlFonts,
  type ZenumlLayoutContext,
} from './measure.ts';
import {
  CORE_FRAME_HEADER,
  CORE_PARTICIPANT_INSET_TOP,
  zenumlMetrics,
  type ZenumlMetrics,
} from './metrics.ts';
import { layoutRows } from './rows.ts';
import type {
  DividerLayout,
  GroupLayout,
  ParticipantLayout,
  Rect,
  RowPlacement,
  TitleLayout,
  ZenumlLayout,
} from './types.ts';

function participantMetaFields(col: MeasuredColumn): Partial<ParticipantLayout> {
  return {
    ...(col.isStarter !== undefined ? { isStarter: col.isStarter } : {}),
    ...(col.annotator !== undefined ? { annotator: col.annotator } : {}),
    ...(col.stereotype !== undefined ? { stereotype: col.stereotype } : {}),
    ...(col.color !== undefined ? { color: col.color } : {}),
    ...(col.groupId !== undefined ? { groupId: col.groupId } : {}),
  };
}

function participantExtraBoxes(col: MeasuredColumn): Partial<ParticipantLayout> {
  return {
    ...(col.emoji !== undefined ? { emoji: col.emoji } : {}),
    ...(col.labelWidth !== undefined ? { labelWidth: col.labelWidth } : {}),
    ...(col.glyphBand !== undefined ? { glyphBand: col.glyphBand } : {}),
    ...(col.reservedIcon ? { reservedIcon: true } : {}),
    ...(col.stereotypeBox !== undefined ? { stereotypeBox: col.stereotypeBox } : {}),
    ...(col.badgeBox !== undefined ? { badgeBox: col.badgeBox } : {}),
  };
}

function buildParticipant(
  col: MeasuredColumn,
  created: number | undefined,
  headerTopY: number,
  bottomY: number
): ParticipantLayout {
  const topY = created ?? headerTopY;
  const lifelineTopY = topY + col.height;
  return {
    id: col.id,
    ast: col.ast,
    label: col.label,
    kind: col.kind,
    isImplicitStarter: col.isImplicitStarter,
    ...participantMetaFields(col),
    x: col.x,
    centerX: col.centerX,
    width: col.width,
    height: col.height,
    topY,
    bottomY: Math.max(bottomY, lifelineTopY),
    lifelineTopY,
    ...(created !== undefined ? { createdY: created } : {}),
    labelBox: col.labelBox,
    ...participantExtraBoxes(col),
  };
}

function buildParticipants(
  columns: readonly MeasuredColumn[],
  createdY: ReadonlyMap<string, number>,
  headerTopY: number,
  bottomY: number
): ParticipantLayout[] {
  return columns.map((col) => buildParticipant(col, createdY.get(col.id), headerTopY, bottomY));
}

function buildGroups(
  cols: ReturnType<typeof layoutColumns>,
  participants: readonly ParticipantLayout[],
  groupTopY: number,
  groupBottomY: number,
  m: ZenumlMetrics
): GroupLayout[] {
  const byId = new Map(participants.map((p) => [p.id, p]));
  const out: GroupLayout[] = [];
  for (const g of cols.groups) {
    const members = g.participants
      .map((id) => byId.get(id))
      .filter((p): p is ParticipantLayout => p !== undefined);
    if (members.length === 0) continue;
    const minX = Math.min(...members.map((p) => p.x)) - m.groupPadX;
    const maxX = Math.max(...members.map((p) => p.x + p.width)) + m.groupPadX;
    const rect: Rect = !m.cells
      ? coreGroupGeometry(members, groupBottomY)
      : {
          x: minX,
          y: groupTopY,
          width: maxX - minX,
          height: groupBottomY - groupTopY,
        };
    out.push({
      id: g.id,
      ast: g.ast,
      rect,
      ...(g.label !== undefined ? { label: g.label } : {}),
      ...(g.labelBox !== undefined ? { labelBox: g.labelBox } : {}),
      ...(g.color !== undefined ? { color: g.color } : {}),
      participants: g.participants,
    });
  }
  return out;
}

function stretchDividers(
  dividers: readonly DividerLayout[],
  x1: number,
  x2: number
): DividerLayout[] {
  return dividers.map((d) => {
    const left = Math.min(d.x1, x1);
    const right = Math.max(d.x2, x2);
    const cx = (left + right) / 2;
    return {
      ...d,
      x1: left,
      x2: right,
      labelRect: {
        ...d.labelRect,
        x: cx - d.labelRect.width / 2,
      },
    };
  });
}

function rectFromBounds(x1: number, y1: number, x2: number, y2: number): Rect {
  return { x: x1, y: y1, width: Math.max(0, x2 - x1), height: Math.max(0, y2 - y1) };
}

function addParticipantExtents(
  box: RectUnion,
  participants: readonly ParticipantLayout[],
  mirrorActors: boolean
): void {
  for (const p of participants) {
    box.add(rectFromBounds(p.x, p.topY, p.x + p.width, p.bottomY));
    if (mirrorActors && !p.isImplicitStarter) {
      box.add({ x: p.x, y: p.bottomY, width: p.width, height: p.height });
    }
  }
}

function addMessageExtents(
  box: RectUnion,
  messages: ReturnType<typeof layoutRows>['messages']
): void {
  for (const msg of messages) {
    if (msg.sequenceBadge) box.add(msg.sequenceBadge.rect);
    const right = Math.max(msg.fromX, msg.toX, msg.selfLoop?.right ?? -Infinity);
    const left = Math.min(msg.fromX, msg.toX);
    const bottom = msg.selfLoop?.bottom ?? msg.y;
    box.add(rectFromBounds(left, msg.y, right, bottom));
    box.add({
      x: msg.labelX - msg.labelBox.width / 2,
      y: msg.labelY - msg.labelBox.height / 2,
      width: msg.labelBox.width,
      height: msg.labelBox.height,
    });
  }
}

function addRowBlockExtents(box: RectUnion, rows: ReturnType<typeof layoutRows>): void {
  for (const a of rows.activations) box.add(a.rect);
  for (const c of rows.comments) box.add(c.rect);
  for (const f of rows.fragments) {
    box.add(f.rect);
    box.add(f.tabRect);
  }
  for (const r of rows.refs) box.add(r.rect);
  for (const d of rows.dividers) {
    box.add(rectFromBounds(d.x1, d.labelRect.y, d.x2, d.labelRect.y + d.labelRect.height));
  }
}

function computeContentExtent(
  participants: readonly ParticipantLayout[],
  groups: readonly GroupLayout[],
  rows: ReturnType<typeof layoutRows>,
  mirrorActors: boolean
): RectUnion {
  const box = new RectUnion();
  addParticipantExtents(box, participants, mirrorActors);
  for (const g of groups) box.add(g.rect);
  addRowBlockExtents(box, rows);
  addMessageExtents(box, rows.messages);
  return box;
}

function finiteRect(box: RectUnion, fallbackW: number, fallbackH: number): Rect {
  const r = box.rect();
  if (!Number.isFinite(r.x) || !Number.isFinite(r.y)) {
    return { x: 0, y: 0, width: fallbackW, height: fallbackH };
  }
  return r;
}

function placeRows(
  model: ZenumlModel,
  cols: ColumnLayoutResult,
  fonts: ZenumlFonts,
  m: ZenumlMetrics,
  ctx: ZenumlLayoutContext,
  placement: RowPlacement
): {
  rows: ReturnType<typeof layoutRows>;
  coreRightEdge: ReturnType<typeof measureCoreRightEdge> | undefined;
} {
  const measuredRows = layoutRows(model.statements, cols, fonts, m, ctx, placement);
  const coreRightEdge =
    !m.cells && cols.columns.length > 0
      ? measureCoreRightEdge(
          measuredRows,
          coreContextWidth(model.statements, cols, fonts, ctx),
          measuredRows.coreBorders?.right ?? 0,
          fonts,
          ctx
        )
      : undefined;
  const rows = coreRightEdge
    ? { ...measuredRows, fragments: coreRightEdge.fragments }
    : measuredRows;

  return { rows, coreRightEdge };
}

interface MeasuredTitle {
  readonly text: string | undefined;
  readonly box: ReturnType<typeof measureText> | undefined;
  readonly frameHeader: number;
  readonly tab: Rect | undefined;
  readonly band: number;
}

function measureDiagramTitle(
  model: ZenumlModel,
  fonts: ZenumlFonts,
  m: ZenumlMetrics,
  ctx: ZenumlLayoutContext
): MeasuredTitle {
  const text = model.title?.trim();
  const box = text ? measureText(text, fonts.title, ctx) : undefined;
  const frameHeader = m.cells ? CORE_FRAME_HEADER : diagramFrameHeader(box);
  const tab = box && !m.cells ? diagramTitleTab(box, frameHeader) : undefined;
  const band = box ? snap(box.height + m.titleGapY, m.cells) : 0;
  return { text, box, frameHeader, tab, band };
}

function placeTitleLayout(
  measured: MeasuredTitle,
  contentRect: Rect,
  m: ZenumlMetrics,
  rawExtent: RectUnion
): TitleLayout | undefined {
  if (!measured.text || !measured.box) return undefined;
  const cx = m.cells
    ? contentRect.x + contentRect.width / 2
    : contentRect.x + measured.box.width / 2 - m.diagramMarginX + 5;
  const cy = m.cells ? measured.box.height / 2 : (measured.frameHeader - 0.5) / 2;
  if (m.cells) {
    rawExtent.add({
      x: cx - measured.box.width / 2,
      y: cy - measured.box.height / 2,
      width: measured.box.width,
      height: measured.box.height,
    });
  }
  return {
    text: measured.text,
    box: measured.box,
    x: cx,
    y: cy,
    ...(measured.tab ? { tabRect: measured.tab } : {}),
  };
}

function encloseTitleTab(frameBounds: Rect, titleTab: Rect | undefined): Rect {
  if (!titleTab) return frameBounds;
  return {
    ...frameBounds,
    width: Math.max(frameBounds.width, Math.ceil(titleTab.width) + 2),
    height: Math.max(frameBounds.height, Math.ceil(titleTab.y + titleTab.height) + 1),
  };
}

function withWorkLimit(input: ZenumlLayoutContext): ZenumlLayoutContext {
  const limit = input.limits?.maxLayoutWork ?? DEFAULT_LIMITS.maxLayoutWork;
  let work = 0;
  return {
    ...input,
    spend(steps) {
      work += steps;
      if (work > limit)
        throw new LimitError(
          'maxLayoutWork',
          limit,
          work,
          'ZenUML layout exceeded its work limit. Reduce the number of calls or nested fragments.'
        );
    },
  };
}

/** Lays out a parsed {@link ZenumlModel} in `px` or `cell` units. */
export function layoutZenuml(parsed: ZenumlModel, input: ZenumlLayoutContext): ZenumlLayout {
  const ctx = withWorkLimit(input);
  const m = zenumlMetrics(ctx.units, ctx.config.zenuml, ctx.theme);
  const compatibility = m.cells
    ? undefined
    : projectCoreCompatibility(parsed, ctx.limits ?? DEFAULT_LIMITS);
  const model = compatibility?.model ?? parsed;
  const fonts = zenumlFonts(ctx);
  const units = ctx.units.id === 'cell' ? 'cell' : 'px';

  const measuredTitle = measureDiagramTitle(model, fonts, m, ctx);
  const { box: titleBox, frameHeader, tab: titleTab, band: titleBand } = measuredTitle;

  const cols = layoutColumns(model, fonts, m, ctx);
  const headerTopY = m.cells
    ? titleBand + cols.groupHeaderHeight
    : frameHeader + CORE_PARTICIPANT_INSET_TOP;
  const groupTopY = m.cells ? titleBand : headerTopY - cols.groupHeaderHeight;
  const rowsStartY = headerTopY + cols.headerHeight + m.firstRowGap;

  const { rows, coreRightEdge } = placeRows(model, cols, fonts, m, ctx, {
    startY: rowsStartY,
    frameHeader,
    emptyAfter: compatibility?.emptyAfter,
  });
  const { coreHeight, participants, groups } = placeLifelines();
  const rawExtent = computeContentExtent(participants, groups, rows, m.mirrorActors);
  const contentRect = finiteRect(rawExtent, m.emptyWidth, m.emptyHeight);

  const dividers = m.cells
    ? stretchDividers(rows.dividers, contentRect.x, contentRect.x + contentRect.width)
    : rows.dividers;

  const title = placeTitleLayout(measuredTitle, contentRect, m, rawExtent);

  for (const d of dividers) {
    rawExtent.add(rectFromBounds(d.x1, d.labelRect.y, d.x2, d.labelRect.y + d.labelRect.height));
  }

  const finalRect = finiteRect(rawExtent, m.emptyWidth, m.emptyHeight);

  const bounds = placeBounds();
  function restoreSource<T extends { readonly ast: string }>(record: T): T {
    const ast = compatibility?.source.get(record.ast);
    return ast === undefined ? record : { ...record, ast };
  }
  const refDrawings = new Map(
    rows.fragments.filter((f) => f.fragment === 'ref').map((f) => [f.ast, f])
  );
  return {
    units,
    participants,
    groups,
    messages: rows.messages.map(restoreSource),
    activations: rows.activations.map(restoreSource),
    comments: rows.comments,
    fragments: rows.fragments.filter((f) => f.fragment !== 'ref'),
    refs: rows.refs.map((ref) => {
      const coreFragment = refDrawings.get(ref.ast);
      return coreFragment ? { ...ref, rect: coreFragment.rect, coreFragment } : ref;
    }),
    dividers,
    ...(title !== undefined ? { title } : {}),
    mirrorActors: m.mirrorActors,
    bounds,
  };

  function placeLifelines(): {
    coreHeight: number | undefined;
    participants: ReturnType<typeof buildParticipants>;
    groups: ReturnType<typeof buildGroups>;
  } {
    const hasContent = cols.columns.length > 0 || model.statements.length > 0;
    const measuredHeight =
      rows.coreHeight === undefined || !hasContent
        ? undefined
        : coreDiagramHeight(rows, frameHeader);
    let lifelineEnd = rows.endY;
    if (measuredHeight !== undefined) lifelineEnd = measuredHeight + frameHeader + 12;
    else if (!m.cells && model.statements.length > 0) lifelineEnd += 39.5;
    const lifelineBottomY = hasContent
      ? snap(Math.max(lifelineEnd, headerTopY + cols.headerHeight + m.footerGapY), m.cells)
      : m.emptyHeight;

    const positionedParticipants = buildParticipants(
      cols.columns,
      rows.createdY,
      headerTopY,
      lifelineBottomY
    );
    const maxFooterH = m.mirrorActors
      ? positionedParticipants.reduce(
          (acc, p) => (p.isImplicitStarter ? acc : Math.max(acc, p.height)),
          0
        )
      : 0;
    const groupBottomY =
      measuredHeight === undefined
        ? lifelineBottomY + maxFooterH + m.groupPadBottom
        : measuredHeight + frameHeader + 13;
    const positionedGroups = buildGroups(cols, positionedParticipants, groupTopY, groupBottomY, m);

    return {
      coreHeight: measuredHeight,
      participants: positionedParticipants,
      groups: positionedGroups,
    };
  }

  function placeBounds(): Rect {
    let frameBounds: Rect = {
      x: Math.floor(finalRect.x - m.diagramMarginX),
      y: m.cells ? Math.floor(finalRect.y - m.diagramMarginY) : 0,
      width: Math.max(
        1,
        Math.ceil(Math.max(finalRect.width, 1, (titleBox?.width ?? 0) + 10) + 2 * m.diagramMarginX)
      ),
      height: Math.max(
        1,
        Math.ceil(
          m.cells ? finalRect.height + 2 * m.diagramMarginY : finalRect.y + finalRect.height + 1
        )
      ),
    };

    if (coreHeight !== undefined && cols.columns.length && !m.mirrorActors) {
      frameBounds = coreFrameBounds(
        cols,
        rows,
        coreHeight + frameHeader + 13,
        frameBounds,
        coreRightEdge?.right
      );
    }
    return encloseTitleTab(frameBounds, titleTab);
  }
}

// ViewBox and content offsets from Core buildGeometry.ts and composeSvg().
function coreDiagramHeight(rows: ReturnType<typeof layoutRows>, frameHeader: number): number {
  let occurrenceBottom = 0;
  let otherBottom = 0;
  let returnBottom = 0;
  for (const act of rows.activations)
    occurrenceBottom = Math.max(occurrenceBottom, act.rect.y + act.rect.height - frameHeader);
  for (const msg of rows.messages) {
    if (msg.kind === 'return')
      returnBottom = Math.max(
        returnBottom,
        msg.y - frameHeader + (msg.coreReturnBottomPad ?? (msg.implicitReturn ? 46 : 44.5))
      );
    else if (msg.kind === 'create') otherBottom = Math.max(otherBottom, msg.y + 40 - frameHeader);
    else otherBottom = Math.max(otherBottom, (msg.selfLoop?.bottom ?? msg.y) - frameHeader);
  }
  for (const f of [...rows.fragments, ...rows.refs])
    otherBottom = Math.max(otherBottom, f.rect.y + f.rect.height - frameHeader);
  for (const d of rows.dividers) otherBottom = Math.max(otherBottom, d.y - frameHeader);
  return Math.max(
    (rows.coreHeight ?? 0) + 28,
    occurrenceBottom + 13,
    otherBottom + 13,
    returnBottom
  );
}

function coreFrameBounds(
  cols: ReturnType<typeof layoutColumns>,
  rows: ReturnType<typeof layoutRows>,
  frameHeight: number,
  fallback: Rect,
  coreRight: number | undefined
): Rect {
  const last = cols.columns.at(-1)!;
  const borders = rows.coreBorders ?? { left: 0, right: 0 };
  let left = 11 + borders.left;
  let numberLeft = 0;
  for (const msg of rows.messages) {
    if (msg.sequenceBadge) numberLeft = Math.min(numberLeft, msg.sequenceBadge.rect.x);
  }
  let extent = 0;
  function include(rect: Rect): void {
    numberLeft = Math.min(numberLeft, rect.x);
    extent = Math.max(extent, rect.x + rect.width);
  }
  for (const d of rows.dividers) include(d.labelRect);
  for (const c of rows.comments) include(c.rect);
  for (const m of rows.messages)
    if (!m.selfLoop) numberLeft = Math.min(numberLeft, m.labelX - m.labelBox.width / 2);
  left += Math.max(0, 10 - left - numberLeft);
  let width = coreRight ?? last.centerX + (last.slotWidth ?? last.width) / 2;
  for (const ref of rows.refs) {
    width = Math.max(width, ref.rect.x + ref.rect.width - borders.right);
  }
  return {
    ...fallback,
    x: -left,
    width: Math.max(width, extent) + left + 11 + borders.right,
    height: frameHeight,
  };
}
