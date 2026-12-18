// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
// From ZenUML Core src/svg/computeReturnDebt.ts.
/**
 * Compute per-statement Y adjustment to compensate for ReturnStatementVM.height=0.
 *
 * In the positioning engine, non-self return statements have height=0, but in HTML
 * they render as ~16px elements. This function walks the DFS-ordered statement list
 * and computes how much each statement's coord.top should be increased.
 *
 * The debt is scoped per block (identified by depth). When a block ends (depth decreases),
 * its accumulated debt propagates to the parent block — because the parent sync/creation
 * statement's coord.height is underestimated by the same amount.
 *
 * Returns a Map with:
 *   key to adjustment for coord.top
 *   "inner:key" to total inner debt for sync/creation statements (for occurrence height)
 */
import type { CoreRow } from './core-vertical.ts';

interface DebtFrame {
  readonly owner: CoreRow | undefined;
  total: number;
  direct: number;
  shift: number;
  assignmentGap: number;
}

function newDebtFrame(owner?: CoreRow): DebtFrame {
  const assignmentGap = owner?.kind === 'sync' && owner.assignment && !owner.isSelf ? 4 : 0;
  return { owner, total: 0, direct: 0, shift: 0, assignmentGap };
}

export function computeReturnDebt(
  statements: readonly CoreRow[],
  returnHeight: number,
  spend?: (steps: number) => void
): Map<string, number> {
  const result = new Map<string, number>();

  const frames = [newDebtFrame()];

  function closeBlock(): void {
    const { owner, total, direct, shift, assignmentGap } = frames.pop()!;
    if (!owner) return;
    const growth =
      owner.kind === 'fragment' ? total + shift : total - Math.min(direct, returnHeight);
    if (growth > 0) result.set(`inner:${owner.key}`, growth);
    const parent = frames.at(-1)!;
    if (owner.kind === 'fragment' || owner.kind === 'sync') parent.total += growth + assignmentGap;
  }

  function addReturnDebt(info: CoreRow, frame: DebtFrame, totalDebt: number): void {
    if (info.kind !== 'return' || info.isSelf || info.height > 0) return;
    // A shifted first return in a sync call needs one extra pixel locally.
    if (frame.direct === 0 && totalDebt !== 0 && info.parentBlockKind === 'sync') frame.shift++;
    frame.total += returnHeight;
    frame.direct += returnHeight;
  }

  function recordBlockOwner(info: CoreRow): void {
    if (
      info.kind === 'fragment' ||
      ((info.kind === 'sync' || info.kind === 'create') && info.hasBlock)
    )
      frames.push(newDebtFrame(info));
  }

  for (const info of statements) {
    const { depth } = info;
    while (frames.length > depth + 1) closeBlock();
    while (frames.length <= depth) frames.push(newDebtFrame());
    const frame = frames[depth]!;
    if (info.sectionReset) {
      frame.total += frame.shift;
      frame.shift = 0;
      frame.direct = 0;
    }
    let totalDebt = 0;
    spend?.(depth + 1);
    for (const { total, shift } of frames) totalDebt += total + shift;
    result.set(info.key, totalDebt);
    addReturnDebt(info, frame, totalDebt);
    recordBlockOwner(info);
  }

  while (frames.length > 1) closeBlock();
  return result;
}
