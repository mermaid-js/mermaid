/**
 * A value wrapped at a width (#1526, D793): the label of a row's value, as one verbatim run per
 * line. A JSON string is data, so no markup, entity or line break in it is read. The text breaks
 * at a single space (the space is dropped at the break); a word wider than the width breaks
 * between two characters.
 */
import type { FontKey, MeasuredLabel, Measurer, StyleBits } from '@mermaid-js/core/text';

/** Cuts `word` into pieces of at most `max` px, by the sum of its characters' widths. */
function pieces(word: string, max: number, font: FontKey, measurer: Measurer, style: StyleBits) {
  const out: string[] = [];
  let piece = '';
  let width = 0;
  for (const ch of word) {
    const w = measurer.width(ch, font, style);
    if (piece !== '' && width + w > max) {
      out.push(piece);
      piece = '';
      width = 0;
    }
    piece += ch;
    width += w;
  }
  out.push(piece);
  return out;
}

/** The lines of `text`: each at most `max` px wide unless one character is wider. */
function breakLines(
  text: string,
  max: number,
  font: FontKey,
  measurer: Measurer,
  style: StyleBits
): string[] {
  const fits = (s: string): boolean => measurer.width(s, font, style) <= max;
  const lines: string[] = [];
  let line: string | undefined;
  for (const word of text.split(' ')) {
    if (line !== undefined && fits(`${line} ${word}`)) {
      line += ` ${word}`;
      continue;
    }
    if (line !== undefined) lines.push(line);
    if (fits(word)) {
      line = word;
      continue;
    }
    const cut = pieces(word, max, font, measurer, style);
    line = cut.pop()!;
    lines.push(...cut);
  }
  lines.push(line ?? '');
  return lines;
}

/** `text` (or pre-split lines) as a label of lines at most `max` px wide. */
export function wrapped(
  text: string | readonly string[],
  max: number,
  font: FontKey,
  measurer: Measurer,
  style: StyleBits = 0
): MeasuredLabel {
  const parts = typeof text === 'string' ? [text] : text;
  const lines = parts.flatMap((part) =>
    measurer.width(part, font, style) <= max ? [part] : breakLines(part, max, font, measurer, style)
  );
  const { ascent, lineHeight } = measurer.metrics(font);
  const widths = lines.map((t) => measurer.width(t, font, style));
  return {
    lines: lines.map((t, i) => [{ text: t, style, width: widths[i]! }]),
    indents: lines.map(() => 0),
    widths,
    width: Math.max(...widths),
    height: lineHeight * lines.length,
    lineHeight,
    baseline: ascent,
    left: true,
  };
}
