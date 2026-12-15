// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
// From ZenUML Core src/parser/FrameBuilder.ts and src/positioning/FrameBorder.ts.
import { FRAGMENT_PADDING } from './metrics.ts';
import { IMPLICIT_STARTER, type ZenumlStatement } from '../model.ts';
import type { ColumnLayoutResult } from './columns.ts';

interface Frame {
  readonly ast: string;
  readonly left: number;
  readonly right: number;
  readonly children: Frame[];
}
interface Scope {
  readonly left: number;
  readonly right: number;
  readonly frames: Frame[];
}

function collectFrame(
  statements: readonly ZenumlStatement[],
  index: ReadonlyMap<string, number>,
  frames: Frame[],
  origin: string
): Scope {
  let left = Infinity;
  let right = -Infinity;
  const touch = (id: string) => {
    const v = index.get(id);
    if (v === undefined) return;
    left = Math.min(left, v);
    right = Math.max(right, v);
  };
  for (const stmt of statements) {
    if ('from' in stmt) {
      touch(stmt.from);
      if (stmt.kind !== 'return' || stmt.explicitArrow) touch(stmt.to);
    }
    if ('statements' in stmt) {
      const child = collectFrame(stmt.statements, index, frames, stmt.to);
      left = Math.min(left, child.left);
      right = Math.max(right, child.right);
      continue;
    }
    if (stmt.kind !== 'fragment' && stmt.kind !== 'ref') continue;
    const frame = childFrame(stmt, index, origin);
    frames.push(frame);
    left = Math.min(left, frame.left);
    right = Math.max(right, frame.right);
  }
  return { left, right, frames };
}

function childFrame(
  stmt: Extract<ZenumlStatement, { kind: 'ref' | 'fragment' }>,
  index: ReadonlyMap<string, number>,
  origin: string
): Frame {
  const children: Frame[] = [];
  const own =
    stmt.kind === 'ref'
      ? stmt.participants.reduce(
          (r, id) => {
            const i = index.get(id);
            return i === undefined ? r : { left: Math.min(i, r.left), right: Math.max(i, r.right) };
          },
          { left: Infinity, right: -Infinity }
        )
      : collectFrame(
          stmt.sections.flatMap((s) => s.statements),
          index,
          children,
          origin
        );
  // Two distinct endpoints define an explicit span. A single endpoint also
  // includes the caller, as the Core context frame does.
  const hasRefSpan = stmt.kind === 'ref' && (stmt.explicitLabel === true || own.left < own.right);
  const originIndex = hasRefSpan ? undefined : index.get(origin);
  const frameLeft = Math.min(originIndex ?? Infinity, own.left);
  const frameRight = Math.max(originIndex ?? -Infinity, own.right);
  return { ast: stmt.ast, left: frameLeft, right: frameRight, children };
}

function longestPath(
  frame: Frame,
  edge: 'left' | 'right',
  spend: ((steps: number) => void) | undefined
): number {
  spend?.(frame.children.length + 1);
  let depth = 0;
  for (const child of frame.children) {
    if (child[edge] === frame[edge]) depth = Math.max(depth, longestPath(child, edge, spend));
  }
  return depth + 1;
}

export function measureCoreFrames(
  statements: readonly ZenumlStatement[],
  cols: ColumnLayoutResult,
  spend?: (steps: number) => void
): {
  frames: ReadonlyMap<string, { x1: number; x2: number; contentInsetLeft: number }>;
  left: number;
  right: number;
} {
  const roots = collectFrame(statements, cols.indexOf, [], IMPLICIT_STARTER).frames;
  const frames = new Map<string, { x1: number; x2: number; contentInsetLeft: number }>();
  let left = 0;
  let right = 0;
  const rootSet = new Set(roots);
  const pending = [...roots];
  while (pending.length) {
    const frame = pending.pop()!;
    const l = cols.columns[frame.left];
    const r = cols.columns[frame.right];
    const borderLeft = longestPath(frame, 'left', spend) * FRAGMENT_PADDING;
    const borderRight = longestPath(frame, 'right', spend) * FRAGMENT_PADDING;
    if (l && r) {
      const spanLeft = l.centerX - (l.slotWidth ?? l.width) / 2;
      const spanRight = r.centerX + (r.slotWidth ?? r.width) / 2;
      frames.set(frame.ast, {
        x1: spanLeft - borderLeft,
        contentInsetLeft: borderLeft + (l.slotWidth ?? l.width) / 2,
        x2: Math.max(spanRight, spanLeft + 100) + borderRight,
      });
    } else {
      const last = cols.columns.at(-1);
      const width = last ? last.centerX + (last.slotWidth ?? last.width) / 2 : 0;
      frames.set(frame.ast, {
        x1: -borderLeft,
        x2: Math.max(200, width) - borderLeft,
        contentInsetLeft: borderLeft,
      });
    }
    if (rootSet.has(frame)) {
      left = Math.max(left, borderLeft);
      right = Math.max(right, borderRight);
    }
    pending.push(...frame.children);
  }
  return { frames, left, right };
}
