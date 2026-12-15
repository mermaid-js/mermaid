/**
 * Participant symbol shapes for the ZenUML SVG renderer (D152).
 * Branches only on `glyphBand > 0` (from `zenumlGlyphBand`), never on theme name or `look`.
 */
import { PARTICIPANT_EMOJI_WIDTH } from '../layout/core-participant.ts';
import type { RenderContext } from '@mermaid-js/core';
import { parseColor } from '@mermaid-js/core/theme';
import { checkStyle, checkCssColor, translate, type SvgWriter } from '@mermaid-js/core/svg';
import { GLYPH_KINDS, type ParticipantLayout, type ZenumlMetrics } from '../layout/index.ts';
import { resolveAuthorColor, type ZenumlPaints } from './paint.ts';
import { drawHostIcon, participantIconOrigin } from '../icons/host.ts';
import {
  drawParticipantBox,
  glyphBandHeight,
  SHAPE_DRAWERS,
  STACK_OFFSET,
} from '../icons/participants.ts';

export interface ParticipantSymbolScene {
  readonly w: SvgWriter;
  readonly p: ParticipantLayout;
  readonly y: number;
  readonly paint: ZenumlPaints;
  readonly m: ZenumlMetrics;
  readonly warn: RenderContext['warn'];
  readonly icon?: RenderContext['icon'];
  readonly artwork?: unknown;
}

function participantPaint(s: ParticipantSymbolScene): ZenumlPaints {
  if (s.p.color === undefined) return s.paint;
  const { actor } = s.paint;
  const fill = resolveAuthorColor(s.p.color, s.p.ast, actor.fill, s.warn);
  const rgb = fill === actor.fill ? undefined : parseColor(s.p.color);
  if (!rgb) return { ...s.paint, actor: { ...actor, fill } };
  // Core Color.ts uses perceived brightness, ignoring alpha, for an authored fill.
  const [r, g, b] = rgb;
  const text = checkCssColor(r * 299 + g * 587 + b * 114 > 128_000 ? '#000' : '#fff');
  return { ...s.paint, actor: { ...actor, fill, text: text ?? actor.text } };
}

interface LabelItem {
  readonly box: ParticipantLayout['labelBox'];
  readonly small: boolean;
}

function participantLabelItems(p: ParticipantLayout): LabelItem[] {
  const items: LabelItem[] = [];
  if (p.badgeBox) items.push({ box: p.badgeBox, small: true });
  if (p.stereotypeBox) items.push({ box: p.stereotypeBox, small: true });
  items.push({ box: p.labelBox, small: false });
  return items;
}

function labelStackStartY(s: ParticipantSymbolScene, totalH: number): number {
  const { p, y } = s;
  if (p.kind === 'collections') {
    const boxH = Math.max(12, p.height - STACK_OFFSET);
    return y + STACK_OFFSET + (boxH - totalH) / 2;
  }
  return y + (p.height - totalH) / 2;
}

const EMOJI_FONT = checkStyle([
  "font-family:'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji','Twemoji Mozilla',sans-serif",
]).text['font-family'];

/** The label and emoji have separate font baselines in Core's participant row. */
function drawPlainParticipantLabel(
  s: ParticipantSymbolScene,
  text: string,
  stereotype?: string
): void {
  const { w, p, y, paint } = s;
  const baseline = y + p.height / 2 - 0.25;
  const width = p.labelWidth ?? p.labelBox.width;
  const hasIcon = GLYPH_KINDS.has(p.kind) || p.reservedIcon === true;
  const emojiWidth = p.emoji === undefined ? 0 : PARTICIPANT_EMOJI_WIDTH;
  const iconWidth = hasIcon ? 28 : 0;
  const rowWidth = emojiWidth + width + 8;
  const rowX = p.centerX + (iconWidth - rowWidth) / 2;
  const emojiX = emojiWidth ? rowX : undefined;
  const labelX = hasIcon || emojiWidth ? rowX + emojiWidth + 4 : p.centerX;
  drawParticipantEmoji(w, p.emoji, emojiX, baseline);
  drawParticipantStereotype(s, stereotype, hasIcon ? labelX + width / 2 : p.centerX, baseline);
  w.open('text', {
    class: 'zenuml-actor-label',
    'data-id': p.id,
    fill: paint.actor.text,
    x: labelX,
    y: baseline + (stereotype ? 8 : 0),
    ...(p.id.includes(':') && p.labelWidth !== undefined
      ? { textLength: p.labelWidth, lengthAdjust: 'spacing' as const }
      : {}),
    'text-anchor': emojiX === undefined && !hasIcon ? 'middle' : 'start',
    'dominant-baseline': 'central',
  });
  w.text(text);
  w.close();
}

function drawParticipantEmoji(
  w: SvgWriter,
  emoji: string | undefined,
  x: number | undefined,
  baseline: number
): void {
  if (emoji !== undefined && x !== undefined) {
    w.open('text', {
      class: 'zenuml-participant-emoji',
      x,
      y: baseline,
      'dominant-baseline': 'central',
      'font-family': EMOJI_FONT,
      'font-size': 14,
    });
    w.text(emoji);
    w.close();
  }
}

function drawParticipantStereotype(
  s: ParticipantSymbolScene,
  stereotype: string | undefined,
  x: number,
  baseline: number
): void {
  const { w, p, paint } = s;
  if (stereotype) {
    w.open('text', {
      class: 'zenuml-actor-meta',
      'data-id': p.id,
      x,
      y: baseline - 8,
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
      fill: paint.actor.text,
    });
    w.text(stereotype);
    w.close();
  }
}

function plainLabel(box: LabelItem['box'] | undefined): string | undefined {
  const line = box?.lines[0];
  if (box?.lines.length !== 1 || line?.length !== 1 || line[0]?.style) return undefined;
  return line[0]?.text;
}

function drawParticipantLabels(s: ParticipantSymbolScene): void {
  const { w, p, paint, m } = s;
  if (p.isImplicitStarter) return;

  const cx =
    p.kind === 'collections'
      ? p.x + (p.width - STACK_OFFSET) / 2
      : p.centerX + (GLYPH_KINDS.has(p.kind) ? (glyphBandHeight(s) + 4) / 2 : 0);
  const items = participantLabelItems(p);
  const totalH =
    items.reduce((sum, item) => sum + item.box.height, 0) +
    (items.length - 1) * m.participantLineGap;

  const stereotype = plainLabel(p.stereotypeBox);
  const plain = !p.badgeBox && (!p.stereotypeBox || (stereotype !== undefined && !p.emoji));
  const label = plain ? plainLabel(p.labelBox) : undefined;
  if (
    (p.kind === 'starter' ||
      p.kind === 'participant' ||
      (GLYPH_KINDS.has(p.kind) && glyphBandHeight(s) === 24)) &&
    label !== undefined
  ) {
    drawPlainParticipantLabel(s, label, stereotype);
    return;
  }

  let cursorY = labelStackStartY(s, totalH);
  for (const item of items) {
    w.label(item.box, cx, cursorY + item.box.height / 2, {
      class: item.small ? 'zenuml-actor-meta' : 'zenuml-actor-label',
      'data-id': p.id,
      fill: paint.actor.text,
      'font-weight': 'normal',
    });
    cursorY += item.box.height + m.participantLineGap;
  }
}

/** Draws a participant shape and its stacked labels (`@Annotator`, `<<stereotype>>`, name). */
export function drawParticipantSymbol(
  input: ParticipantSymbolScene,
  position: 'top' | 'bottom'
): void {
  const scene = { ...input, paint: participantPaint(input) };
  const { w, p } = scene;
  w.open('g', {
    class: `zenuml-participant-box zenuml-participant-${position} zenuml-kind-${p.kind}`,
    'data-id': p.id,
  });
  if (GLYPH_KINDS.has(p.kind)) {
    drawParticipantBox(scene);
    const band = glyphBandHeight(scene);
    const { x, y } = participantIconOrigin(scene, band);
    w.open('g', {
      class: 'zenuml-participant-icon',
      transform: translate(x, y),
    });
    SHAPE_DRAWERS[p.kind]({
      ...scene,
      y: 0,
      p: { ...p, x: 0, centerX: band / 2, width: band, height: band },
    });
    w.close();
  } else {
    SHAPE_DRAWERS[p.kind](scene);
    drawHostIcon(scene);
  }
  drawParticipantLabels(scene);
  w.close();
}
