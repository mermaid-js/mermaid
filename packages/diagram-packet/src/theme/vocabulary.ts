import type { DiagramThemeVarDef } from '@mermaid-js/core/theme';
import { blockFillVar, blockStrokeVar, perSlot } from './slots.ts';

/** `usedBy` of every row: packet reads them all. */
const PACKET: readonly string[] = ['packet'];

/**
 * Packet's theme variables (spec #421 "v13 entries", D331, D335, D540; spec #414 T0b): v12's
 * ten `packet.*` style options (`styles.ts:5-16`) as flat variables, each with its key under the
 * table's `packet` section, so `themeVariables.packet.labelColor` sets `packetLabelColor`.
 * `pnpm gen:theme` writes `generated/variables.ts` from them.
 *
 * D909: where `packetSlotColors` is set, field `i` is "tint and outline" in palette slot
 * `i mod 12`: fill `packetBlockFill<n>`, stroke `packetBlockStroke<n>`. v12 has none of these.
 */

const slotColor =
  (alias: string) =>
  (n: number): DiagramThemeVarDef => ({ alias: alias + n, kind: 'color', usedBy: PACKET });

export const THEME_VARIABLES: Readonly<Record<string, DiagramThemeVarDef>> = {
  packetStartByteColor: { alias: 'pks', kind: 'color', usedBy: PACKET, nested: 'startByteColor' },
  packetEndByteColor: { alias: 'pke', kind: 'color', usedBy: PACKET, nested: 'endByteColor' },
  packetLabelColor: { alias: 'pkl', kind: 'color', usedBy: PACKET, nested: 'labelColor' },
  packetTitleColor: { alias: 'pkt', kind: 'color', usedBy: PACKET, nested: 'titleColor' },
  packetBlockStrokeColor: {
    alias: 'pkb',
    kind: 'color',
    usedBy: PACKET,
    nested: 'blockStrokeColor',
  },
  packetBlockFillColor: { alias: 'pkf', kind: 'color', usedBy: PACKET, nested: 'blockFillColor' },
  packetByteFontSize: { alias: 'pkbz', kind: 'length', usedBy: PACKET, nested: 'byteFontSize' },
  packetLabelFontSize: { alias: 'pklz', kind: 'length', usedBy: PACKET, nested: 'labelFontSize' },
  packetTitleFontSize: { alias: 'pktz', kind: 'length', usedBy: PACKET, nested: 'titleFontSize' },
  packetBlockStrokeWidth: {
    alias: 'pkbw',
    kind: 'length',
    usedBy: PACKET,
    nested: 'blockStrokeWidth',
  },
  packetSlotColors: { alias: 'pkn', kind: 'flag', usedBy: PACKET },
  ...perSlot(blockFillVar, slotColor('pkf')),
  ...perSlot(blockStrokeVar, slotColor('pkb')),
};
