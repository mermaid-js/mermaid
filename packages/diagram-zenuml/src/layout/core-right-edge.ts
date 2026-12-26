// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
// Adapted from ZenUML Core src/svg/buildGeometry.ts and src/positioning/FragmentHeaderWidth.ts.
import { FRAGMENT_PADDING, LABEL_PADDING } from './metrics.ts';
import { resolveEmoji } from '../emoji.ts';
import type { ZenumlStatement } from '../model.ts';
import type { ColumnLayoutResult } from './columns.ts';
import {
  coreTextWidth,
  formatCreateLabel,
  formatSyncLabel,
  type ZenumlFonts,
  type ZenumlLayoutContext,
} from './measure.ts';
import type { RowLayoutResult } from './rows.ts';
import type { FragmentLayout } from './types.ts';

function bottom(fragment: FragmentLayout): number {
  return fragment.rect.y + fragment.rect.height;
}

function containY(outer: FragmentLayout, inner: FragmentLayout): boolean {
  return outer.rect.y <= inner.rect.y && bottom(outer) >= bottom(inner);
}

function fragmentMinimumWidth(
  f: FragmentLayout,
  fonts: ZenumlFonts,
  ctx: ZenumlLayoutContext
): number {
  let width = Math.ceil(f.tabRect.width) + 22;
  const guardWidth = (condition: string, keywordWidth: number) =>
    Math.ceil(
      10 +
        coreTextWidth(resolveEmoji(condition), fonts.bold, ctx, 'svg') +
        keywordWidth +
        (keywordWidth && condition ? 4 : 0)
    );
  if (f.guardCondition) {
    width = Math.max(width, guardWidth(f.guardCondition, f.guardHeading?.width ?? 0));
  }
  for (const sec of f.sections)
    if (sec.kind === 'catch' || sec.kind === 'finally')
      width = Math.max(width, (sec.keyword?.width ?? 0) + (sec.conditionWidth ?? 0) + 18);
  if (f.fragment === 'alt') {
    for (const sec of f.sections) {
      width = Math.max(width, guardWidth(sec.condition ?? '', sec.keyword?.width ?? 0));
    }
  }
  return width;
}

/**
 * Core WidthOfContext.ts measures the full source signature for self calls before
 * expanding the frame to fit the actual painted labels and loops.
 */
export function coreContextWidth(
  statements: readonly ZenumlStatement[],
  cols: ColumnLayoutResult,
  fonts: ZenumlFonts,
  ctx: ZenumlLayoutContext
): number {
  const last = cols.columns.at(-1);
  if (!last) return 0;
  const right = last.centerX + (last.slotWidth ?? last.width) / 2;
  let extra = 0;

  function measureSelf(stmt: ZenumlStatement, creationOwner?: string): void {
    if (!('from' in stmt)) return;
    // Core's width collector uses the newly created instance as the owner
    // of a keyword return inside its constructor, even when the SVG points elsewhere.
    const constructorReturn =
      stmt.kind === 'return' && !stmt.explicitArrow && stmt.from === creationOwner;
    if (stmt.from !== stmt.to && !constructorReturn) return;
    if (stmt.kind === 'sync' && stmt.targetsVirtualStarter) return;
    const col = cols.byId.get(stmt.from);
    if (!col) return;
    const label = selfSignature(stmt);
    const creationPadding = stmt.kind === 'create' ? (col.slotWidth ?? col.width) / 2 : 0;
    const width = coreTextWidth(label, fonts.main, ctx, 'column-gap') + creationPadding;
    extra = Math.max(extra, width - (right - col.centerX));
  }

  function visit(rows: readonly ZenumlStatement[], creationOwner?: string): void {
    for (const stmt of rows) {
      if (stmt.kind === 'fragment') {
        for (const section of stmt.sections) visit(section.statements, creationOwner);
      }
      if ('statements' in stmt) {
        visit(stmt.statements, stmt.kind === 'create' ? stmt.to : undefined);
      }
      measureSelf(stmt, creationOwner);
    }
  }
  visit(statements);
  return Math.max(100, right) + extra;
}

function selfSignature(stmt: Extract<ZenumlStatement, { readonly from: string }>): string {
  if (!('statements' in stmt)) return stmt.label;
  const label =
    stmt.kind === 'create' ? formatCreateLabel(stmt, false) : formatSyncLabel(stmt, false);
  // Match MessageCollector's width-only prefix. The real SVG label omits it.
  return stmt.assignee === undefined
    ? label
    : `${[stmt.assignee, stmt.assigneeType].filter(Boolean).join(':')} = ${label}`;
}

interface FragmentSpan {
  readonly fragment: FragmentLayout;
  right: number;
  depth: number;
}

function fitMessageLabels(messages: RowLayoutResult['messages'], initialRight: number): number {
  let right = initialRight;
  for (const m of messages) {
    if (m.selfLoop) continue;
    right = Math.max(right, m.labelX + m.labelBox.width / 2 + LABEL_PADDING);
  }
  return right;
}

/** Expand the innermost owning frame around painted self-call ink after the slot pass. */
function fitSelfCalls(
  messages: RowLayoutResult['messages'],
  spans: FragmentSpan[],
  fonts: ZenumlFonts,
  ctx: ZenumlLayoutContext
): number {
  let right = 0;
  for (const m of messages) {
    if (!m.selfLoop) continue;
    const signatureX = m.selfAssignment?.signatureX ?? m.fromX + 6;
    const width = coreTextWidth(resolveEmoji(m.label), fonts.main, ctx, 'svg');
    const contentRight = Math.round(Math.max(m.fromX + 29.5, signatureX + width)) + LABEL_PADDING;
    right = Math.max(right, contentRight);
    let owner: FragmentSpan | undefined;
    const top = m.coreSelfTop ?? m.y;
    ctx.spend?.(spans.length);
    for (const span of spans) {
      const frame = span.fragment;
      if (
        top >= frame.rect.y &&
        m.selfLoop.bottom <= bottom(frame) &&
        (!owner || frame.rect.height < owner.fragment.rect.height)
      ) {
        owner = span;
      }
    }
    if (owner) owner.right = Math.max(owner.right, contentRight);
  }
  return right;
}

function countContainingSpans(spans: FragmentSpan[]): void {
  for (const inner of spans) {
    for (const outer of spans) {
      if (
        outer !== inner &&
        containY(outer.fragment, inner.fragment) &&
        outer.fragment.rect.x <= inner.fragment.rect.x &&
        outer.right >= inner.right
      ) {
        inner.depth++;
      }
    }
  }
}

/** Applies the Core SVG post-passes in their original order. Coordinates share one origin. */
export function measureCoreRightEdge(
  rows: RowLayoutResult,
  initialRight: number,
  frameBorderRight: number,
  fonts: ZenumlFonts,
  ctx: ZenumlLayoutContext
): { right: number; fragments: FragmentLayout[] } {
  let right = initialRight;
  const spans = rows.fragments.map((fragment) => ({
    fragment,
    right: fragment.rect.x + fragment.rect.width,
    depth: 0,
  }));

  right = fitMessageLabels(rows.messages, right);

  ctx.spend?.(2 * spans.length * spans.length);
  countContainingSpans(spans);

  for (const entry of spans) {
    const target = right + frameBorderRight - entry.depth * FRAGMENT_PADDING;
    if (entry.right >= target - 20 && entry.right < target) entry.right = target;
  }

  right = Math.max(right, fitSelfCalls(rows.messages, spans, fonts, ctx) - frameBorderRight);

  for (const inner of [...spans].sort((a, b) => a.fragment.rect.height - b.fragment.rect.height)) {
    const { fragment: f } = inner;
    inner.right = Math.max(
      inner.right,
      f.rect.x + fragmentMinimumWidth(f, fonts, ctx),
      f.tabRect.x + f.tabRect.width
    );
    for (const outer of spans) {
      const { fragment: parent } = outer;
      if (parent.rect.y < f.rect.y && parent.rect.x <= f.rect.x && containY(parent, f)) {
        outer.right = Math.max(outer.right, inner.right + FRAGMENT_PADDING);
      }
    }
    right = Math.max(right, inner.right - frameBorderRight);
  }

  return {
    right,
    fragments: spans.map(({ fragment, right: fragmentRight }) => ({
      ...fragment,
      rect: { ...fragment.rect, width: fragmentRight - fragment.rect.x },
    })),
  };
}
