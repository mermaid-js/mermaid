// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
// Derived from ZenUML Core src/svg/buildParticipantGeometry.ts and src/svg/svgConstants.ts.
const PARTICIPANT_BOX_PADDING = 16;
const PARTICIPANT_ICON_ROW_WIDTH = 28;
export const PARTICIPANT_EMOJI_WIDTH = 22;
const STEREOTYPE_BOX_OVERHEAD = 8;
const MIN_PARTICIPANT_WIDTH = 80;
const PARTICIPANT_MAX_WIDTH = 250;

export interface ParticipantMeasurement {
  readonly textWidth: number;
  readonly icon: boolean;
  readonly emoji: boolean;
  readonly stereotypeWidth?: number;
}

/** SVG visual width. The caller provides font measurements from its render context. */
export function coreParticipantWidth(m: ParticipantMeasurement): number {
  const iconWidth = m.icon ? PARTICIPANT_ICON_ROW_WIDTH : 0;
  const emojiWidth = m.emoji ? PARTICIPANT_EMOJI_WIDTH : 0;
  const stereotypeBoxWidth =
    m.stereotypeWidth === undefined ? 0 : m.stereotypeWidth + STEREOTYPE_BOX_OVERHEAD;
  return Math.min(
    Math.max(
      m.textWidth + PARTICIPANT_BOX_PADDING + iconWidth + emojiWidth,
      stereotypeBoxWidth,
      MIN_PARTICIPANT_WIDTH
    ),
    PARTICIPANT_MAX_WIDTH
  );
}

/** Slot sizing from Core src/positioning/Coordinates.ts. Core measures slots
 * separately from the visible participant boxes. */
export function coreParticipantSlot(m: ParticipantMeasurement, margin: number): number {
  const iconWidth = m.icon ? 40 : 0;
  const emojiWidth = m.emoji ? 24 : 0;
  const labelWidth = Math.round(m.textWidth);
  const stereotypeWidth = Math.round(m.stereotypeWidth ?? 0);
  return (
    Math.max(labelWidth + iconWidth + emojiWidth, stereotypeWidth, MIN_PARTICIPANT_WIDTH) + margin
  );
}
