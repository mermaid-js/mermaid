// Parsers group tokens by name. Preprocessing only collects diagnostics and can leave this
// table with the parser kit in the diagram chunks (R-PERF-8).
import type { TokenKind } from './tokens.ts';

/** Maximum number of names in an "expected" list (R-ERR-2). */
export const MAX_EXPECTED = 5;

/**
 * Per-diagram table that groups raw token kinds under human names, e.g.
 * `['an arrow', [T.Arrow, T.ThickArrow]]`. Every token kind a parser can
 * expect should appear in exactly one group. Order matters: names come out in table order.
 */
export class ExpectedTable {
  private readonly byKind = new Map<TokenKind, number>();
  private readonly groups: readonly string[];

  constructor(groups: readonly (readonly [name: string, kinds: readonly TokenKind[]])[]) {
    this.groups = groups.map(([name]) => name);
    groups.forEach(([, kinds], i) => {
      for (const k of kinds) if (!this.byKind.has(k)) this.byKind.set(k, i);
    });
  }

  /** Human names for `kinds`, deduplicated, in table order, at most {@link MAX_EXPECTED}. */
  names(kinds: Iterable<TokenKind>): string[] {
    const hit = new Set<number>();
    for (const k of kinds) {
      const g = this.byKind.get(k);
      if (g !== undefined) hit.add(g);
    }
    return [...hit]
      .sort((a, b) => a - b)
      .slice(0, MAX_EXPECTED)
      .map((g) => this.groups[g] ?? '');
  }

  /** Human name of one kind, for "got …"; `unexpected text` when it is not in the table. */
  name(kind: TokenKind): string {
    const g = this.byKind.get(kind);
    return g === undefined ? 'unexpected text' : (this.groups[g] ?? '');
  }
}
