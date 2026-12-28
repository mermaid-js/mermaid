/**
 * Participant column sizing and horizontal placement for ZenUML layout.
 * Measures participant labels, stereotypes, badges, group labels, and message labels upfront
 * so adjacent columns expand cleanly to avoid overlapping labels (especially in `cell` mode).
 */
import { reservesCoreIconSlot } from '../render/icons/reserved.ts';
import {
  coreParticipantSlot,
  coreParticipantWidth,
  type ParticipantMeasurement,
} from './core-participant.ts';
import { fromPx, type UnitProfile } from '@mermaid-js/core/layout';
import type { FontKey, MeasuredLabel } from '@mermaid-js/core/text';
import {
  IMPLICIT_STARTER,
  type ZenumlCreateMessage,
  type ZenumlModel,
  type ZenumlParticipant,
  type ZenumlParticipantKind,
  type ZenumlStatement,
  type ZenumlSyncMessage,
} from '../model.ts';
import {
  assignmentReturn,
  formatCreateLabel,
  formatSyncLabel,
  half,
  coreTextWidth,
  measureText,
  snap,
  type ZenumlFonts,
  type ZenumlLayoutContext,
} from './measure.ts';
import { emojiGlyph, resolveEmoji } from '../emoji.ts';
import { GROUP_TITLE_FONT_SIZE, type ZenumlMetrics } from './metrics.ts';
import { solveSpanPositions, type SpanConstraint } from './span-positions.ts';

/** Participant kinds drawn with an inline icon beside their text label in SVG mode. */
export const GLYPH_KINDS: ReadonlySet<ZenumlParticipantKind> = new Set([
  'actor',
  'boundary',
  'control',
  'entity',
  'database',
]);

export interface MeasuredColumn {
  readonly id: string;
  readonly ast: string;
  readonly label: string;
  readonly kind: ZenumlParticipantKind;
  readonly isImplicitStarter: boolean;
  readonly isStarter?: boolean;
  readonly annotator?: string;
  readonly stereotype?: string;
  readonly color?: string;
  readonly groupId?: string;
  readonly createdBy?: string;
  readonly labelBox: MeasuredLabel;
  readonly emoji?: string;
  readonly labelWidth?: number;
  readonly stereotypeBox?: MeasuredLabel;
  readonly badgeBox?: MeasuredLabel;
  readonly glyphBand?: number;
  readonly reservedIcon?: true;
  width: number;
  readonly slotWidth?: number;
  height: number;
  x: number;
  centerX: number;
}

export interface MeasuredGroup {
  readonly id: string;
  readonly ast: string;
  readonly label?: string;
  readonly labelBox?: MeasuredLabel;
  readonly color?: string;
  readonly participants: readonly string[];
}

export interface ColumnLayoutResult {
  readonly columns: MeasuredColumn[];
  readonly byId: Map<string, MeasuredColumn>;
  readonly indexOf: Map<string, number>;
  readonly groups: MeasuredGroup[];
  readonly headerHeight: number;
  readonly groupHeaderHeight: number;
}

function badgeTextOf(p: ZenumlParticipant, reservedIcon = false): string | undefined {
  if (reservedIcon) return undefined;
  if (p.kind === 'cloud') return `@${p.annotator ?? 'Cloud'}`;
  if (p.annotator !== undefined && p.kind === 'participant') return `@${p.annotator}`;
  return undefined;
}

function measureImplicitStarter(
  fonts: ZenumlFonts,
  m: ZenumlMetrics,
  ctx: ZenumlLayoutContext
): MeasuredColumn {
  const labelBox = measureText('', fonts.main, ctx);
  const height = Math.max(m.participantMinHeight, m.starterRadius * 2 + m.participantPadY * 2);
  return {
    id: IMPLICIT_STARTER,
    ast: 'starter',
    label: '',
    kind: 'starter',
    isImplicitStarter: true,
    labelBox,
    width: m.starterWidth,
    ...(!m.cells ? { slotWidth: m.starterWidth + m.actorMargin } : {}),
    height: snap(height, m.cells),
    x: 0,
    centerX: 0,
  };
}

function stereotypeTextOf(p: ZenumlParticipant, cells: boolean): string | undefined {
  if (!p.stereotype) return undefined;
  return cells ? `<<${p.stereotype}>>` : `\u00AB${p.stereotype}\u00BB`;
}

function participantMetadata(p: ZenumlParticipant): Partial<MeasuredColumn> {
  return {
    ...(p.isStarter !== undefined ? { isStarter: p.isStarter } : {}),
    ...(p.annotator !== undefined ? { annotator: p.annotator } : {}),
    ...(p.stereotype !== undefined ? { stereotype: p.stereotype } : {}),
    ...(p.color !== undefined ? { color: p.color } : {}),
    ...(p.groupId !== undefined ? { groupId: p.groupId } : {}),
    ...(p.createdBy !== undefined ? { createdBy: p.createdBy } : {}),
  };
}

function optionalBox(
  text: string | undefined,
  font: FontKey,
  ctx: ZenumlLayoutContext
): MeasuredLabel | undefined {
  return text ? measureText(text, font, ctx) : undefined;
}

function separateEmojiRow(p: ZenumlParticipant, m: ZenumlMetrics, reservedIcon: boolean): boolean {
  if (m.cells || p.stereotype || badgeTextOf(p, reservedIcon)) return false;
  if (p.kind === 'participant' || p.kind === 'starter') return true;
  return GLYPH_KINDS.has(p.kind) && (m.glyphBand || m.glyphClassicHeight) === 24;
}

interface MeasuredParticipantLabels {
  readonly labelBox: MeasuredLabel;
  readonly stereotypeBox?: MeasuredLabel;
  readonly badgeBox?: MeasuredLabel;
  readonly maxTextWidth: number;
  readonly textStackH: number;
}

function measureParticipantLabels(
  p: ZenumlParticipant,
  fonts: ZenumlFonts,
  m: ZenumlMetrics,
  ctx: ZenumlLayoutContext,
  reservedIcon: boolean
): MeasuredParticipantLabels {
  const separateEmoji = separateEmojiRow(p, m, reservedIcon);
  const text =
    separateEmoji || p.emoji === undefined ? p.label : `${emojiGlyph(p.emoji)} ${p.label}`;
  const labelBox = measureText(text, fonts.bold, ctx, Infinity, 'node', false);
  const stereotypeBox = optionalBox(stereotypeTextOf(p, m.cells), fonts.small, ctx);
  const badgeBox = optionalBox(
    m.cells && p.annotator ? `@${p.annotator}` : badgeTextOf(p, reservedIcon),
    fonts.small,
    ctx
  );
  const boxes = [labelBox, stereotypeBox, badgeBox].filter(
    (b): b is MeasuredLabel => b !== undefined
  );
  const maxTextWidth = Math.max(...boxes.map((b) => b.width));
  const textStackH =
    boxes.reduce((sum, b) => sum + b.height, 0) + (boxes.length - 1) * m.participantLineGap;
  return {
    labelBox,
    ...(stereotypeBox ? { stereotypeBox } : {}),
    ...(badgeBox ? { badgeBox } : {}),
    maxTextWidth,
    textStackH,
  };
}

function participantWidth(
  p: ZenumlParticipant,
  textWidth: number,
  m: ZenumlMetrics,
  units: UnitProfile
): number {
  const explicitW = p.width !== undefined ? fromPx(units, p.width, 'x', m.participantMinWidth) : 0;
  let width = Math.max(m.participantMinWidth, textWidth + 2 * m.participantPadX, explicitW);
  if (m.cells && width % 2 === 0) width += 1;
  return snap(width, m.cells);
}

function participantHeight(
  p: ZenumlParticipant,
  labels: MeasuredParticipantLabels,
  m: ZenumlMetrics,
  coreShape: boolean
): { readonly height: number; readonly glyphBand?: number } {
  const glyphBand = GLYPH_KINDS.has(p.kind) && m.glyphBand > 0 ? m.glyphBand : undefined;
  // Core's normal SVG header is 40px regardless of intrinsic line metrics.
  if (coreShape && labels.labelBox.lines.length === 1) {
    return { height: m.participantMinHeight, glyphBand };
  }
  const { textStackH } = labels;
  if (m.cells || !GLYPH_KINDS.has(p.kind)) {
    const height = Math.max(m.participantMinHeight, textStackH + 2 * m.participantPadY);
    return { height: snap(height, m.cells) };
  }
  const glyphHeight = glyphBand ?? m.glyphClassicHeight;
  const height = Math.max(
    m.participantMinHeight,
    Math.max(glyphHeight, textStackH) + 2 * m.participantPadY
  );
  return {
    height: snap(height, m.cells),
    ...(glyphBand !== undefined ? { glyphBand } : {}),
  };
}

function visualParticipant(p: ZenumlParticipant, cells: boolean): ZenumlParticipant {
  // Selecting an already typed participant as starter does not remove its icon.
  if (cells || p.kind !== 'starter' || p.annotator === undefined) return p;
  const type = p.annotator.toLowerCase();
  const kind = [...GLYPH_KINDS].find((key) => key === type);
  return kind === undefined ? p : { ...p, kind };
}

function measuredParticipantFields(
  p: ZenumlParticipant,
  labels: MeasuredParticipantLabels,
  m: ZenumlMetrics,
  labelWidth: number,
  optional: { readonly emoji?: string; readonly reservedIcon: boolean; readonly glyphBand?: number }
): Omit<MeasuredColumn, 'width' | 'height' | 'x' | 'centerX' | 'slotWidth'> {
  const { emoji, reservedIcon, glyphBand } = optional;
  return {
    id: p.id,
    ast: p.ast,
    label: p.label,
    kind: p.kind,
    isImplicitStarter: false,
    ...participantMetadata(p),
    labelBox: labels.labelBox,
    ...(!m.cells ? { labelWidth } : {}),
    ...(emoji ? { emoji } : {}),
    ...(reservedIcon ? { reservedIcon: true } : {}),
    ...(labels.stereotypeBox ? { stereotypeBox: labels.stereotypeBox } : {}),
    ...(labels.badgeBox ? { badgeBox: labels.badgeBox } : {}),
    ...(glyphBand !== undefined ? { glyphBand } : {}),
  };
}

function participantSlotWidth(
  m: ZenumlMetrics,
  measurement: ParticipantMeasurement,
  width: number,
  coreShape: boolean
): Pick<MeasuredColumn, 'slotWidth'> {
  if (m.cells) return {};
  return {
    slotWidth: coreShape
      ? Math.max(width, coreParticipantSlot(measurement, m.actorMargin))
      : width + m.actorMargin,
  };
}

function measureParticipant(
  source: ZenumlParticipant,
  fonts: ZenumlFonts,
  m: ZenumlMetrics,
  units: UnitProfile,
  ctx: ZenumlLayoutContext
): MeasuredColumn {
  const p = visualParticipant(source, m.cells);
  const reservedIcon = !m.cells && reservesCoreIconSlot(p.annotator);
  const labels = measureParticipantLabels(p, fonts, m, ctx, reservedIcon);
  const iconWidth =
    !m.cells && (GLYPH_KINDS.has(p.kind) || reservedIcon)
      ? (m.glyphBand || m.glyphClassicHeight) + 4
      : 0;
  const emoji =
    separateEmojiRow(p, m, reservedIcon) && p.emoji !== undefined ? emojiGlyph(p.emoji) : undefined;
  // The classic slot measures the source spelling in the normal theme font.
  // A code-formatted alias can paint wider in monospace even after removing its delimiters.
  const labelWidth = Math.max(
    coreTextWidth(resolveEmoji(p.label), fonts.bold, ctx, 'svg'),
    labels.labelBox.width
  );
  // The classic 24px icon uses a separate slot width in Core, even when the visible box
  // already has the correct width. Retain the native sizing for custom bands and badges.
  const defaultGlyphBand = m.glyphBand === 0 || m.glyphBand === m.glyphClassicHeight;
  const coreShape = !m.cells && p.width === undefined && defaultGlyphBand && !labels.badgeBox;
  const measurement: ParticipantMeasurement = {
    textWidth: labelWidth,
    icon: iconWidth > 0,
    emoji: emoji !== undefined,
    ...(labels.stereotypeBox
      ? { stereotypeWidth: coreTextWidth(`«${p.stereotype}»`, fonts.bold, ctx, 'svg') }
      : {}),
  };

  const width = coreShape
    ? coreParticipantWidth(measurement)
    : participantWidth(p, labels.maxTextWidth + iconWidth + (emoji ? 20 : 0), m, units);
  const { height, glyphBand } = participantHeight(p, labels, m, coreShape);
  return {
    ...measuredParticipantFields(p, labels, m, labelWidth, { emoji, reservedIcon, glyphBand }),
    width,
    ...participantSlotWidth(m, measurement, width, coreShape),
    height,
    x: 0,
    centerX: 0,
  };
}

interface SpanDemand {
  readonly from: string;
  readonly to: string;
  readonly labelWidth: number;
  readonly creation?: boolean;
  readonly selfReach?: number;
}

function messageDemandWidth(label: string, fonts: ZenumlFonts, ctx: ZenumlLayoutContext): number {
  return ctx.units.id === 'cell'
    ? measureText(label, fonts.main, ctx).width
    : coreTextWidth(label, fonts.main, ctx, 'column-gap');
}

function pushCallDemands(
  stmt: ZenumlSyncMessage | ZenumlCreateMessage,
  label: string,
  fonts: ZenumlFonts,
  ctx: ZenumlLayoutContext,
  out: SpanDemand[],
  active: Map<string, number>
): void {
  const isSelf = stmt.kind === 'sync' && stmt.from === stmt.to && !stmt.targetsVirtualStarter;
  out.push({
    from: stmt.from,
    to: stmt.to,
    labelWidth: messageDemandWidth(label, fonts, ctx),
    ...(stmt.kind === 'create' ? { creation: true } : {}),
    ...(isSelf
      ? {
          selfReach: selfCallReach(
            label,
            stmt.assignee,
            stmt.assigneeType,
            active.get(stmt.from) ?? 0,
            fonts,
            ctx
          ),
        }
      : {}),
  });
  const depth = active.get(stmt.to) ?? 0;
  active.set(stmt.to, depth + 1);
  collectMessageDemands(stmt.statements, fonts, ctx, out, active);
  if (depth) active.set(stmt.to, depth);
  else active.delete(stmt.to);
  const ret = assignmentReturn(stmt);
  if (ret !== undefined) {
    out.push({
      from: stmt.to,
      to: stmt.from,
      labelWidth: messageDemandWidth(ret, fonts, ctx),
    });
  }
}

function selfCallReach(
  label: string,
  assignee: string | undefined,
  assigneeType: string | undefined,
  depth: number,
  fonts: ZenumlFonts,
  ctx: ZenumlLayoutContext
): number {
  if (ctx.units.id === 'cell') return 0;
  const labelWidth = measureText(label, fonts.main, ctx, Infinity, 'edge').width;
  const assignment = assignee
    ? coreTextWidth([assignee, assigneeType].filter(Boolean).join(':'), fonts.main, ctx, 'svg') +
      coreTextWidth('=', fonts.main, ctx, 'svg') +
      8
    : 0;
  return depth * 7 + Math.max(30, 6 + labelWidth + assignment) + 8;
}

function signalDemand(
  stmt: Extract<ZenumlStatement, { kind: 'async' | 'return' }>,
  depth: number,
  fonts: ZenumlFonts,
  ctx: ZenumlLayoutContext
): SpanDemand {
  const demand = {
    from: stmt.from,
    to: stmt.to,
    labelWidth: messageDemandWidth(stmt.label, fonts, ctx),
  };
  if (stmt.kind !== 'async' || stmt.from !== stmt.to) return demand;
  return {
    ...demand,
    selfReach: selfCallReach(stmt.label, undefined, undefined, depth, fonts, ctx),
  };
}

function collectStatementDemands(
  stmt: ZenumlStatement,
  fonts: ZenumlFonts,
  ctx: ZenumlLayoutContext,
  out: SpanDemand[],
  active: Map<string, number>
): void {
  if (stmt.kind === 'sync') {
    pushCallDemands(stmt, formatSyncLabel(stmt, ctx.units.id === 'cell'), fonts, ctx, out, active);
    return;
  }
  if (stmt.kind === 'create') {
    pushCallDemands(
      stmt,
      formatCreateLabel(stmt, ctx.units.id === 'cell'),
      fonts,
      ctx,
      out,
      active
    );
    return;
  }
  if (stmt.kind === 'async' || stmt.kind === 'return') {
    out.push(signalDemand(stmt, active.get(stmt.from) ?? 0, fonts, ctx));
    return;
  }
  if (stmt.kind === 'fragment') {
    for (const sec of stmt.sections) collectMessageDemands(sec.statements, fonts, ctx, out, active);
  }
}

function collectMessageDemands(
  statements: readonly ZenumlStatement[],
  fonts: ZenumlFonts,
  ctx: ZenumlLayoutContext,
  out: SpanDemand[],
  active = new Map<string, number>()
): void {
  for (const stmt of statements) {
    collectStatementDemands(stmt, fonts, ctx, out, active);
  }
}

function placePositions(
  columns: readonly MeasuredColumn[],
  gaps: readonly number[],
  cells: boolean
): void {
  let cursor = 0;
  for (let i = 0; i < columns.length; i++) {
    const col = columns[i]!;
    col.x = cursor;
    col.centerX = cursor + half(col.width, cells);
    cursor += col.width + (gaps[i] ?? 0);
  }
}

function expandSelfGap(
  columns: readonly MeasuredColumn[],
  gaps: number[],
  idx: number,
  labelWidth: number,
  m: ZenumlMetrics
): void {
  if (idx >= gaps.length) return;
  const selfNeed = Math.max(m.selfLoopReach, labelWidth) + m.messageLabelPadX;
  const current =
    half(columns[idx]!.width, m.cells) + gaps[idx]! + half(columns[idx + 1]!.width, m.cells);
  if (current < selfNeed) gaps[idx] = gaps[idx]! + snap(selfNeed - current, m.cells);
}

function expandSpanGaps(
  columns: readonly MeasuredColumn[],
  gaps: number[],
  lo: number,
  hi: number,
  needed: number,
  cells: boolean
): void {
  let span = half(columns[lo]!.width, cells) + half(columns[hi]!.width, cells);
  for (let i = lo; i < hi; i++) span += gaps[i]!;
  for (let i = lo + 1; i < hi; i++) span += columns[i]!.width;
  if (span >= needed) return;
  const share = snap((needed - span) / (hi - lo), cells);
  for (let i = lo; i < hi; i++) gaps[i] = gaps[i]! + share;
}

function expandGapsForMessages(
  columns: readonly MeasuredColumn[],
  indexOf: ReadonlyMap<string, number>,
  gaps: number[],
  demands: readonly SpanDemand[],
  m: ZenumlMetrics
): void {
  const numExtra = m.cells && m.showSequenceNumbers ? m.numberRadius * 2 + m.numberOffsetX : 0;
  for (const d of demands) {
    const fi = indexOf.get(d.from);
    const ti = indexOf.get(d.to);
    if (fi === undefined || ti === undefined) continue;
    if (fi === ti) {
      expandSelfGap(columns, gaps, fi, d.labelWidth, m);
      continue;
    }
    const needed = d.labelWidth + m.messageLabelPadX + numExtra;
    expandSpanGaps(columns, gaps, Math.min(fi, ti), Math.max(fi, ti), needed, m.cells);
  }
}

function groupTitleSpans(
  groups: readonly MeasuredGroup[],
  columns: readonly MeasuredColumn[],
  indexOf: ReadonlyMap<string, number>,
  slots: number[],
  actorMargin: number
): SpanConstraint[] {
  const groupSpans: SpanConstraint[] = [];
  for (const group of groups) {
    if (!group.labelBox) continue;
    const indices = group.participants.flatMap((id) => {
      const index = indexOf.get(id);
      return index === undefined ? [] : [index];
    });
    if (!indices.length) continue;
    const from = Math.min(...indices);
    const to = Math.max(...indices);
    const minimum = group.labelBox.width + 8;
    if (from === to) slots[from] = Math.max(slots[from]!, minimum + actorMargin);
    else
      groupSpans.push({
        from,
        to,
        length: minimum - (columns[from]!.width + columns[to]!.width) / 2,
      });
  }
  return groupSpans;
}

function addMessageSpans(
  demands: readonly SpanDemand[],
  indexOf: ReadonlyMap<string, number>,
  slots: readonly number[],
  labelPad: number,
  constraints: SpanConstraint[]
): void {
  for (const demand of demands) {
    const from = indexOf.get(demand.from);
    const to = indexOf.get(demand.to);
    if (from === undefined || to === undefined) continue;
    if (from === to) {
      if (demand.selfReach && from + 1 < slots.length)
        constraints.push({ from, to: from + 1, length: demand.selfReach });
      continue;
    }
    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    const creationWidth = demand.creation ? slots[to]! / 2 : 0;
    constraints.push({
      from: lo,
      to: hi,
      length: demand.labelWidth + creationWidth + labelPad,
    });
  }
}

function placeSpanPositions(
  columns: readonly MeasuredColumn[],
  indexOf: ReadonlyMap<string, number>,
  demands: readonly SpanDemand[],
  groups: readonly MeasuredGroup[],
  m: ZenumlMetrics,
  spend: ZenumlLayoutContext['spend']
): void {
  const slots = columns.map((column) => column.slotWidth ?? column.width + m.actorMargin);
  const groupSpans = groupTitleSpans(groups, columns, indexOf, slots, m.actorMargin);
  const constraints: SpanConstraint[] = slots.slice(1).map((slot, i) => ({
    from: i,
    to: i + 1,
    length: (slots[i]! + slot) / 2,
  }));
  constraints.push(...groupSpans);
  addMessageSpans(demands, indexOf, slots, m.messageLabelPadX, constraints);
  const positions = solveSpanPositions(columns.length, constraints, spend);
  // Core starts at the slot's left edge, independently of the visible box width.
  // Keeping that origin also avoids a fractional frame transform on SVG text.
  const origin = (slots[0] ?? 0) / 2;
  for (const [i, column] of columns.entries()) {
    column.centerX = origin + positions[i]!;
    column.x = column.centerX - column.width / 2;
  }
}

function expandSingleGroup(
  columns: readonly MeasuredColumn[],
  indexOf: ReadonlyMap<string, number>,
  gaps: number[],
  g: MeasuredGroup,
  m: ZenumlMetrics
): void {
  if (!g.labelBox || g.participants.length === 0) return;
  const indices = g.participants
    .map((id) => indexOf.get(id))
    .filter((idx): idx is number => idx !== undefined);
  if (indices.length === 0) return;
  const lo = Math.min(...indices);
  const hi = Math.max(...indices);
  let span = columns[lo]!.width;
  for (let i = lo; i < hi; i++) span += gaps[i]! + columns[i + 1]!.width;
  const needed = g.labelBox.width + 2 * m.groupPadX;
  if (span >= needed) return;
  const deficit = snap(needed - span, m.cells);
  if (lo === hi) {
    columns[lo]!.width += deficit;
    return;
  }
  const share = snap(deficit / (hi - lo), m.cells);
  for (let i = lo; i < hi; i++) gaps[i] = gaps[i]! + share;
}

function expandForGroups(
  columns: readonly MeasuredColumn[],
  indexOf: ReadonlyMap<string, number>,
  gaps: number[],
  groups: readonly MeasuredGroup[],
  m: ZenumlMetrics
): void {
  for (const g of groups) {
    expandSingleGroup(columns, indexOf, gaps, g, m);
  }
}

function measureGroups(
  model: ZenumlModel,
  fonts: ZenumlFonts,
  ctx: ZenumlLayoutContext
): MeasuredGroup[] {
  const titleFont =
    ctx.units.id === 'cell' ? fonts.bold : { ...fonts.bold, size: GROUP_TITLE_FONT_SIZE };
  return model.groups.map((g) => ({
    id: g.id,
    ast: g.ast,
    ...(g.label !== undefined ? { label: g.label } : {}),
    ...(g.label !== undefined
      ? { labelBox: measureText(g.label, titleFont, ctx, Infinity, 'group') }
      : {}),
    ...(g.color !== undefined ? { color: g.color } : {}),
    participants: g.participants,
  }));
}

function initialGaps(columns: readonly MeasuredColumn[], m: ZenumlMetrics): number[] {
  const gaps: number[] = [];
  for (let i = 0; i + 1 < columns.length; i++) {
    const left = columns[i]!;
    const right = columns[i + 1]!;
    let gap = m.actorMargin;
    if (left.groupId !== right.groupId) {
      gap +=
        (left.groupId !== undefined ? m.groupPadX : 0) +
        (right.groupId !== undefined ? m.groupPadX : 0);
    }
    gaps.push(gap);
  }
  return gaps;
}

function computeGroupHeaderHeight(groups: readonly MeasuredGroup[], m: ZenumlMetrics): number {
  if (groups.length === 0) return 0;
  const maxLabelH = groups.reduce((acc, g) => Math.max(acc, g.labelBox?.height ?? 0), 0);
  return snap(m.groupPadTop + (maxLabelH > 0 ? maxLabelH + m.groupLabelGap : 0), m.cells);
}

/** Measures all participant columns and groups, and assigns horizontal column coordinates. */
export function layoutColumns(
  model: ZenumlModel,
  fonts: ZenumlFonts,
  m: ZenumlMetrics,
  ctx: ZenumlLayoutContext
): ColumnLayoutResult {
  const columns: MeasuredColumn[] = [];
  // Core OrderedParticipants supplies a visual starter to an empty context.
  // Keep it out of the public semantic model and preserve the cell renderer.
  if (model.hasImplicitStarter || (!m.cells && model.participants.length === 0)) {
    columns.push(measureImplicitStarter(fonts, m, ctx));
  }
  for (const p of model.participants) {
    columns.push(measureParticipant(p, fonts, m, ctx.units, ctx));
  }

  const byId = new Map<string, MeasuredColumn>();
  const indexOf = new Map<string, number>();
  for (let i = 0; i < columns.length; i++) {
    const col = columns[i]!;
    byId.set(col.id, col);
    indexOf.set(col.id, i);
  }

  const groups = measureGroups(model, fonts, ctx);
  const budget = m.cells ? ctx.config.ascii?.maxWidth : undefined;
  const naturalWidth =
    columns.reduce((n, c) => n + c.width, 0) + m.actorMargin * Math.max(0, columns.length - 1);
  const gaps = initialGaps(
    columns,
    typeof budget === 'number' && naturalWidth > budget ? { ...m, actorMargin: 1 } : m
  );
  const demands: SpanDemand[] = [];
  collectMessageDemands(model.statements, fonts, ctx, demands);
  if (m.cells) {
    expandGapsForMessages(columns, indexOf, gaps, demands, m);
    expandForGroups(columns, indexOf, gaps, groups, m);
    placePositions(columns, gaps, true);
  } else {
    placeSpanPositions(columns, indexOf, demands, groups, m, ctx.spend);
  }

  const topCols = columns.filter((c) => c.createdBy === undefined);
  const heightSource = topCols.length > 0 ? topCols : columns;
  const headerHeight = heightSource.length > 0 ? Math.max(...heightSource.map((c) => c.height)) : 0;
  for (const col of topCols) col.height = headerHeight;

  const groupHeaderHeight = computeGroupHeaderHeight(groups, m);
  return { columns, byId, indexOf, groups, headerHeight, groupHeaderHeight };
}
