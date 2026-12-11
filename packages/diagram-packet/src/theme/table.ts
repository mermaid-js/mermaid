import type { DiagramThemeEntries, DiagramThemeTable } from '@mermaid-js/core/theme';
import { slotOutline, slotTint } from '@mermaid-js/shared/theme/tint';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';
import { blockFillVar, blockStrokeVar, perSlot } from './slots.ts';

/** The light entry's colours (v12 `styles.ts`): the fallback under every theme. */
const LIGHT = {
  packetStartByteColor: 'black',
  packetEndByteColor: 'black',
  packetLabelColor: 'black',
  packetTitleColor: 'black',
  packetBlockStrokeColor: 'black',
  packetBlockFillColor: '#efefef',
  // Every slot is the one fill and the one stroke, but in the `indigo` family (D909).
  ...perSlot(blockFillVar, () => 'packetBlockFillColor'),
  ...perSlot(blockStrokeVar, () => 'packetBlockStrokeColor'),
} as const;

/**
 * v12 `styles.ts`'s lengths in px; the dark entry falls back to them. One fill and one stroke
 * for every field (`packetSlotColors` off), as v12 draws.
 */
const LENGTHS = {
  packetSlotColors: false,
  packetByteFontSize: 10,
  packetLabelFontSize: 12,
  packetTitleFontSize: 14,
  packetBlockStrokeWidth: 1,
} as const;

/** The dark entry (v12 `theme-dark.js:328-335`), over the light one in a family's dark themes. */
const DARK: DiagramThemeEntries = {
  rules: {
    packetStartByteColor: 'primaryTextColor',
    packetEndByteColor: 'primaryTextColor',
    packetLabelColor: 'primaryTextColor',
    packetTitleColor: 'primaryTextColor',
    packetBlockStrokeColor: 'primaryTextColor',
    packetBlockFillColor: 'background',
  },
};

/**
 * Packet draws alike in every family (D227): v12's lengths, and the dark colours in the family's
 * dark themes.
 */
const ENTRIES_FOR_EVERY_FAMILY = { tokens: LENGTHS, dark: DARK };

/** The theme's ink (D909). */
const INK = 'textColor';

/**
 * D909: fields cycle the palette slots as "tint and outline", 1.5 px, all text in the theme's
 * ink. An author's `packetBlockFillColor` or `packetBlockStrokeColor` still paints every field.
 */
const TINTED = {
  fallback: 'redux',
  tokens: { packetSlotColors: true, packetBlockStrokeWidth: 1.5 },
  rules: {
    packetStartByteColor: INK,
    packetEndByteColor: INK,
    packetLabelColor: INK,
    packetTitleColor: INK,
    ...perSlot(blockFillVar, (n) => `ifSet(packetBlockFillColor, ${slotTint(n)})`),
    ...perSlot(blockStrokeVar, (n) => `ifSet(packetBlockStrokeColor, ${slotOutline(n)})`),
  },
} as const;

/**
 * Packet's theme table (`DiagramPlugin.theme`, D331, D335, D540, spec #421 "v13 entries"): the
 * variables of `vocabulary.ts` in section `packet`. It names no theme (D331): every family takes
 * the light entry (v12's literals) and, in its dark themes (the `dark` trait, not the author's
 * `darkMode`, as v12 keyed packet by theme), the dark entry (v12 `dark`'s `primaryTextColor` inks
 * on `background`). The lengths are the same in every theme but the `indigo` family's (D909),
 * whose fields cycle the palette slots.
 */
export const theme: DiagramThemeTable = {
  section: 'packet',
  vars: THEME_VARIABLE_TABLE,
  rules: { light: LIGHT },
  families: {
    classic: ENTRIES_FOR_EVERY_FAMILY,
    redux: ENTRIES_FOR_EVERY_FAMILY,
    indigo: TINTED,
    neo: { fallback: 'redux' },
  },
};
