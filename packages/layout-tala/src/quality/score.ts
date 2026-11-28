// Ported from d2 d2layouts/d2talalayout/internal/quality/score.go (d2 411e9ce52): `finite`,
// which inspection reads. The rest of score.go (`Score` and its order) comes with the scoring
// (#1479), in this file.

/** Go's `finite`: neither NaN nor an infinity. */
export function finite(value: number): boolean {
  return !Number.isNaN(value) && value !== Infinity && value !== -Infinity;
}
