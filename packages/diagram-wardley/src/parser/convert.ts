/**
 * Value conversion as v12 ran it (parser-method §3): Langium's default string converter for
 * quoted names, notes and annotations, wardley's own converter for a link's `; label`, and
 * `common/valueConverter.ts` for `title`, `accTitle` and `accDescr`, then commonDb's setters.
 * Every input is a token's text as v12's lexer read it (`cook()`ed).
 *
 * The scans are linear (R-PARSE-7, pitfall 5): v12's `/\s+$/gm` backtracks over a long blank
 * run inside a line, so it is written out by hand here.
 */
import { labelRanges, SEMI, setLabel, trimmedRange } from '@mermaid-js/core/parser-kit';
import type { AstNode, Range } from '@mermaid-js/core/parser-kit';
import { stringValue } from '@mermaid-js/shared/parser/rule';
import type { WardleyLabel } from '../model.ts';

export {
  accDescrValue,
  accTitleValue,
  stringValue,
  titleValue,
} from '@mermaid-js/shared/parser/rule';
export { displayText } from '@mermaid-js/shared/parser/display-text';

const RE_MARKDOWN_VALUE = /^`([^`]*)`$/;

/**
 * A quoted string as the label rule reads it (#1368): the value of the cooked token (`cook()`,
 * whose codes are character references), and, for a double-quoted markdown string
 * (`"`…`"`), the mark and the text without its backticks. A single-quoted one is no markdown
 * string, as everywhere.
 */
export function quotedLabel(cooked: string, quote: string): WardleyLabel {
  const text = stringValue(cooked);
  const md = quote === '"' ? RE_MARKDOWN_VALUE.exec(text)?.[1] : undefined;
  return md === undefined ? { text } : { text: md, markdown: true };
}

/** `;` and the rest of the line: v12's wardley value converter, `substring(1).trim()`. */
export function linkLabelValue(image: string): string {
  return image.slice(1).trim();
}

/** A coordinate as the model holds it ({@link toPercent}). */
export interface Percent {
  /** 0–100; 100 when out of range. */
  readonly percent: number;
  /** Written as a fraction of the axis (at most 1), not as a percentage. */
  readonly fraction: boolean;
  /** Inside 0–100 % (else `WARDLEY_OUT_OF_RANGE`, kept as 100). */
  readonly inRange: boolean;
}

/**
 * A coordinate as the model holds it (v12 `toPercent`, D428): up to 1 a fraction of the axis,
 * above it a percentage; outside 0–100 out of range (`WARDLEY_OUT_OF_RANGE`) and kept as 100.
 */
export function toPercent(value: number): Percent {
  const fraction = value <= 1;
  const percent = fraction ? value * 100 : value;
  return percent < 0 || percent > 100
    ? { percent: 100, fraction, inRange: false }
    : { percent, fraction, inRange: true };
}

/** Set `labelRange`/`labelTextRange` from a Wardley quoted string token (D966). */
export function setWardleyQuotedLabel(node: AstNode, src: string, range: Range): void {
  setLabel(node, labelRanges(src, range, { quotes: 'both', markdown: true }));
}

/** Set `labelRange`/`labelTextRange` on a Wardley link from its arrow `+'…'` or `; label` (D966). */
export function setWardleyLinkLabel(
  node: AstNode,
  src: string,
  arrowRange: Range | undefined,
  linkLabelRange: Range | undefined
): void {
  if (arrowRange) {
    const raw = src.slice(arrowRange.start, arrowRange.end);
    const open = raw.indexOf("'");
    const close = raw.lastIndexOf("'");
    if (open >= 0 && close > open) {
      setLabel(
        node,
        labelRanges(
          src,
          { start: arrowRange.start + open, end: arrowRange.start + close + 1 },
          { quotes: 'single' }
        )
      );
      return;
    }
  }
  if (!linkLabelRange) return;
  const start =
    linkLabelRange.start < linkLabelRange.end && src.charCodeAt(linkLabelRange.start) === SEMI
      ? linkLabelRange.start + 1
      : linkLabelRange.start;
  const lr = trimmedRange(src, { start, end: linkLabelRange.end });
  if (lr) setLabel(node, lr);
}

/** Set `labelRange` on a Wardley `Title` node (D966). */
export function setWardleyTitleLabel(node: AstNode, src: string): void {
  const lr = trimmedRange(src, {
    start: Math.min(node.range.start + 'title'.length, node.range.end),
    end: node.range.end,
  });
  if (lr) setLabel(node, lr);
}
