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

export function computeReturnDebt(
  statements: readonly CoreRow[],
  returnHeight: number,
  spend?: (steps: number) => void
): Map<string, number> {
  const result = new Map<string, number>();

  // Stack tracks per-depth cumulative debt. Index = depth.
  const debtByDepth: number[] = [0];
  // Track only direct returns at each depth (excludes child-propagated debt)
  const directDebtByDepth: number[] = [0];
  let maxDepth = 0;

  // Track which sync/creation statements own each depth level
  // so we can assign inner debt when closing their blocks
  const blockOwnerKeys: (string | null)[] = [null]; // depth 0 = root (no owner)
  const blockOwnerKinds: (CoreRow['kind'] | null)[] = [null];
  // Non-block assignment shift: tracks +1px CSS height excess per depth.
  // This shifts subsequent statements down but does NOT propagate as inner debt
  // (parent occurrences shouldn't grow for this).
  const nbAssignShift: number[] = [0];
  // Track whether each block owner has an assignment return (+5px compensation).
  // The positioning engine adds +11 for assignment returns, but HTML renders ~16px.
  // This +5 gap must be propagated as debt so subsequent statements shift down.
  const blockHasAssignment: boolean[] = [false];

  // Use the occurrence's inner growth, rather than raw return debt, to shift following rows.
  function closeBlock(): void {
    const closedDebt = debtByDepth.pop() ?? 0;
    const directDebt = directDebtByDepth.pop() ?? 0;
    const ownerKey = blockOwnerKeys.pop();
    const ownerKind = blockOwnerKinds.pop();
    const hasAssign = blockHasAssignment.pop();
    const shift = nbAssignShift.pop() ?? 0;
    maxDepth--;
    const innerDebt = closedDebt - directDebt + Math.max(directDebt - returnHeight, 0);
    if (ownerKey && innerDebt > 0) result.set(`inner:${ownerKey}`, innerDebt);
    if (ownerKey && ownerKind === 'fragment') {
      const growth = closedDebt + shift;
      if (growth > 0) result.set(`inner:${ownerKey}`, growth);
      debtByDepth[maxDepth] = (debtByDepth[maxDepth] ?? 0) + growth;
    } else if (ownerKey && ownerKind === 'sync') {
      debtByDepth[maxDepth] = (debtByDepth[maxDepth] ?? 0) + innerDebt;
      if (hasAssign) debtByDepth[maxDepth] = (debtByDepth[maxDepth] ?? 0) + 4;
    }
  }

  function descendTo(depth: number): void {
    while (maxDepth < depth) {
      maxDepth++;
      debtByDepth.push(0);
      directDebtByDepth.push(0);
      blockOwnerKeys.push(null);
      blockOwnerKinds.push(null);
      blockHasAssignment.push(false);
      nbAssignShift.push(0);
    }
  }

  function addReturnDebt(info: CoreRow, totalDebt: number): void {
    if (info.kind !== 'return' || info.isSelf || info.height > 0) return;
    const { depth } = info;
    const directDebt = directDebtByDepth[depth] ?? 0;
    debtByDepth[depth] = (debtByDepth[depth] ?? 0) + returnHeight;
    directDebtByDepth[depth] = directDebt + returnHeight;
    // The first adjusted return in a sync block needs one extra pixel, without propagation.
    if (directDebt === 0 && totalDebt !== 0 && info.parentBlockKind === 'sync') {
      nbAssignShift[depth] = (nbAssignShift[depth] ?? 0) + 1;
    }
  }

  function recordBlockOwner(info: CoreRow): void {
    if (
      info.kind !== 'fragment' &&
      ((info.kind !== 'sync' && info.kind !== 'create') || !info.hasBlock)
    )
      return;
    const depth = info.depth + 1;
    const hasAssign = info.kind === 'sync' && info.assignment && !info.isSelf;
    if (depth > maxDepth) maxDepth = depth;
    debtByDepth[depth] = 0;
    directDebtByDepth[depth] = 0;
    blockOwnerKeys[depth] = info.key;
    blockOwnerKinds[depth] = info.kind;
    blockHasAssignment[depth] = hasAssign;
  }

  for (const info of statements) {
    const { depth } = info;
    while (maxDepth > depth) closeBlock();
    descendTo(depth);
    if (info.sectionReset && depth < debtByDepth.length) {
      debtByDepth[depth] = (debtByDepth[depth] ?? 0) + (nbAssignShift[depth] ?? 0);
      nbAssignShift[depth] = 0;
      directDebtByDepth[depth] = 0;
    }
    let totalDebt = 0;
    spend?.(depth + 1);
    for (let d = 0; d <= depth; d++) {
      totalDebt += (debtByDepth[d] ?? 0) + (nbAssignShift[d] ?? 0);
    }
    result.set(info.key, totalDebt);
    addReturnDebt(info, totalDebt);
    recordBlockOwner(info);
  }

  while (maxDepth > 0) closeBlock();
  return result;
}
