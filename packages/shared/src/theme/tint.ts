/**
 * "Tint and outline" (D909): the paint of an item that takes a palette slot in a theme whose
 * per-item colour is a pale fill behind a strong outline. A diagram's theme table writes these
 * rules in its family entry; a renderer never computes them.
 */

/**
 * The rule for the fill of palette slot `n`: the theme's own pale fill (`bkgColorArray`) where
 * it carries one, else the slot's outline colour mixed into the page at `weight` percent, which
 * is what a dark theme with no pale fills shows.
 */
export const slotTint = (n: number, weight = 16): string =>
  `slot(bkgColorArray, ${n}, mix(background, borderColorArray${n}, ${weight}%))`;

/**
 * The rule for the outline of palette slot `n`: the theme's slot (a palette entry is written as
 * a literal), else, in a theme of the family with no per-item colours, the node border.
 */
export const slotOutline = (n: number): string => `slot(borderColorArray, ${n}, nodeBorder)`;
