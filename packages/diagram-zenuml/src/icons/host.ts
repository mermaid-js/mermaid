import { translate, writeFragment } from '@mermaid-js/core/svg';
import type { ParticipantSymbolScene } from '../render/symbols.ts';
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
          (44 + (p.emoji === undefined ? 0 : 20) + (p.labelWidth ?? p.labelBox.width)) / 2 +
          4
        : p.x + 4,
    y: y + (p.height - band) / 2 + (p.kind === 'boundary' && band === 24 ? 2.75 : 0),
  };
}

export function drawHostIcon(s: ParticipantSymbolScene): void {
  if (!s.p.reservedIcon || !s.p.annotator) return;
  const annotation = s.p.annotator.toLowerCase();
  const band = glyphBandHeight(s);
  const local = artworkGlyph(
    s.artwork,
    annotation,
    band,
    s.w,
    s.hostIconGradients === true,
    s.warn
  );
  const glyph =
    local ??
    s.icon?.(
      `zenuml:${annotation}`,
      band,
      s.hostIconGradients
        ? { registerIconGradient: (gradient) => s.w.linearGradient(gradient) }
        : undefined
    );
  if (!glyph) return;
  const { x, y } = participantIconOrigin(s, band);
  s.w.open('g', { class: 'zenuml-participant-icon', transform: translate(x, y) });
  writeFragment(s.w, glyph);
  s.w.close();
}
