import type { DiagramThemeVarDef } from '@mermaid-js/core/theme';

/** `usedBy` of every row: mindmap reads them all. */
const MINDMAP: readonly string[] = ['mindmap'];

/**
 * The mindmap's theme variables (spec #294 T4, D288; spec #414 T1b, D331), moved out of core
 * with their aliases: plain nodes drawn rounded with v12's redux paints, v12 neo's outlined
 * nodes, and edges in `nodeBorder`. `pnpm gen:theme` writes `generated/variables.ts` from them.
 *
 * D909: `mindmapTintedNodes` turns on "tint and outline" (a section's nodes fill
 * `mindmapSectionFill<k>` with a `mindmapSectionBorder<k>` outline, `k` the section's palette
 * slot, 1 to 11; text in `textColor`, edges and the root's ring in `lineColor`), with the root's
 * ring `mindmapRootStrokeWidth` wide and its label at `mindmapRootFontWeight`.
 */

/** The palette slots sections take (v12 `MAX_SECTIONS`: slot 0 is the root's). */
const SECTION_SLOTS = Array.from({ length: 11 }, (_, i) => i + 1);

const perSlot = (name: string, alias: string): [string, DiagramThemeVarDef][] =>
  SECTION_SLOTS.map((k) => [
    `${name}${k}`,
    { alias: `${alias}${k}`, kind: 'color', usedBy: MINDMAP },
  ]);

export const THEME_VARIABLES: Readonly<Record<string, DiagramThemeVarDef>> = {
  mindmapRoundedNodes: { alias: 'mmr', kind: 'flag', usedBy: MINDMAP },
  mindmapOutlinedNodes: { alias: 'mmo', kind: 'flag', usedBy: MINDMAP },
  mindmapBorderEdges: { alias: 'mme', kind: 'flag', usedBy: MINDMAP },
  mindmapTintedNodes: { alias: 'mmt', kind: 'flag', usedBy: MINDMAP },
  mindmapRootStrokeWidth: { alias: 'mmw', kind: 'length', usedBy: MINDMAP },
  mindmapRootFontWeight: { alias: 'mmg', kind: 'weight', usedBy: MINDMAP },
  ...Object.fromEntries(perSlot('mindmapSectionFill', 'mmf')),
  ...Object.fromEntries(perSlot('mindmapSectionBorder', 'mmb')),
};
