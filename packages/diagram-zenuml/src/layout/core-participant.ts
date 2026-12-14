// Derived from ZenUML Core src/svg/buildParticipantGeometry.ts and src/svg/svgConstants.ts.
// Copyright (c) 2022 Peng Xiao. MIT license, see ../../LICENSE-ZENUML-CORE.
const PARTICIPANT_BOX_PADDING = 16;
const PARTICIPANT_ICON_ROW_WIDTH = 28;
const PARTICIPANT_EMOJI_WIDTH = 20;
const STEREOTYPE_BOX_OVERHEAD = 8;
const MIN_PARTICIPANT_WIDTH = 80;
const PARTICIPANT_MAX_WIDTH = 250;

interface ParticipantMeasurement {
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
