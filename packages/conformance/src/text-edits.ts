/**
 * Range and edit helpers that the language-service symbols captures share
 * (`<type>/symbols-capture.ts`, D863, #1044): a range as a map key, range containment, and a
 * rename's edits applied to a text.
 */
import type { Range } from '@mermaid-js/core/parser-kit';

/** `r` as a key, `start:end`; `none` for no range. */
export const rangeKey = (r: Range | undefined): string => (r ? `${r.start}:${r.end}` : 'none');

/** Whether `r` lies within `outer`, ends included. */
export const rangeInside = (r: Range, outer: Range): boolean =>
  outer.start <= r.start && r.end <= outer.end;

/** `text` with `edits` applied; the edits do not overlap, and are applied from the end. */
export function applyEdits(
  text: string,
  edits: readonly { range: Range; newText: string }[]
): string {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.range.start - a.range.start))
    out = out.slice(0, e.range.start) + e.newText + out.slice(e.range.end);
  return out;
}
