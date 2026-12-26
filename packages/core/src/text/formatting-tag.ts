import type { StyleBits } from './measurer.ts';

// The tags that are drawn (D566, D710), with the `Style` bit each sets: Bold 1, Italic 2,
// Sub 8, Sup 16, Underline 32, Strike 64 (as numbers, which keeps core small).
export const TAG_STYLE: Readonly<Record<string, StyleBits>> = {
  b: 1,
  strong: 1,
  i: 2,
  em: 2,
  sub: 8,
  sup: 16,
  u: 32,
  ins: 32,
  s: 64,
  strike: 64,
  del: 64,
};

const RE_TAG = new RegExp(
  `<(\\/?)(br|${Object.keys(TAG_STYLE).join('|')})(?:\\s[^<>]*)?\\/?>`,
  'iy'
);

export function formattingTagAt(source: string, at: number): RegExpExecArray | null {
  RE_TAG.lastIndex = at;
  return RE_TAG.exec(source);
}
