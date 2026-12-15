import { translate, writeFragment } from '@mermaid-js/core/svg';
import { PARTICIPANT_EMOJI_WIDTH } from '../layout/core-participant.ts';
import type { ParticipantSymbolScene } from '../render/symbols.ts';
import { defaultBrandIcon, drawDefaultBrandIcon } from './brand-vector.ts';
import { artworkGlyph } from './artwork.ts';
import { glyphBandHeight } from './participants.ts';

export function participantIconOrigin(
  s: ParticipantSymbolScene,
  band: number
): { x: number; y: number } {
  const { p, y } = s;
  return {
    x:
      band === 24
        ? p.centerX -
          (44 +
            (p.emoji === undefined ? 0 : PARTICIPANT_EMOJI_WIDTH) +
            (p.labelWidth ?? p.labelBox.width)) /
            2 +
          4
        : p.x + 4,
    y: y + (p.height - band) / 2 + (p.kind === 'boundary' && band === 24 ? 2.75 : 0),
  };
}

export function drawHostIcon(s: ParticipantSymbolScene): void {
  if (!s.p.reservedIcon || !s.p.annotator) return;
  const annotation = s.p.annotator.toLowerCase();
  const band = glyphBandHeight(s);
  const glyph =
    artworkGlyph(s.artwork, annotation, band, s.warn) ?? s.icon?.(`zenuml:${annotation}`, band);
  const brand = glyph ? undefined : defaultBrandIcon(annotation);
  if (!glyph && !brand) return;
  const { x, y } = participantIconOrigin(s, band);
  s.w.open('g', { class: 'zenuml-participant-icon', transform: translate(x, y) });
  if (glyph) writeFragment(s.w, glyph);
  else if (brand) drawDefaultBrandIcon(s.w, brand, band);
  s.w.close();
}
