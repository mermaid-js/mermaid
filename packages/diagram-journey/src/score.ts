/**
 * The journey score scale and the score a face is drawn at (D226). Outside `layout/` so the
 * language facet (hover's mean score) reads it without pulling in layout code (R-LANG-8).
 */

import type { Range } from '@mermaid-js/core/parser-kit';
import { trimmed } from '@mermaid-js/shared/parser/facet';

/** The score scale (D226). */
export const SCORE = { min: 0, max: 5, mid: 3 } as const;

/** The first field of the task data token, without its leading colon or surrounding blanks. */
export function scoreRange(text: string, data: Range): Range {
  const start = data.start + 1;
  const colon = text.indexOf(':', start);
  return trimmed(text, { start, end: colon >= 0 && colon < data.end ? colon : data.end });
}

/** The score a face is drawn at (D226): `NaN` at the middle, the rest clamped to the scale. */
export function drawnScore(score: number): number {
  if (Number.isNaN(score)) return SCORE.mid;
  return Math.min(SCORE.max, Math.max(SCORE.min, score));
}
