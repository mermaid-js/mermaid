// Embedded diagram blocks (ADR-15): a node that holds another diagram, rendered before the
// draw and looked up by id. Its frame is core's (`@mermaid-js/core/svg/framed`): the host's
// filled outline, an optional title band, an opaque inset canvas panel, and the inner <svg>.
import type { EmbeddedDiagram, EmbeddedText } from '@mermaid-js/core';
import { framedSize, titleStrip } from '@mermaid-js/core/svg/framed';
import type { FlowRenderContext } from './context.ts';
import type { ShapeSize } from './shapes.ts';

/** What a block node holds: the rendered inner diagram, or nothing (a stand-in box). */
export type EmbedSlot = EmbeddedDiagram | null;

/** What a block node holds in text output: the inner diagram's text, or nothing. */
export type EmbedText = EmbeddedText;

export { embedTextSize } from '@mermaid-js/core/svg/framed';

/** The rendered block for `id`, or `null` when there is none. */
export function embedSlot(ctx: FlowRenderContext, id: string): EmbedSlot {
  return ctx.embed?.(id) ?? null;
}

/** The box of a block: the inner diagram (none: a stand-in), the padding and the title strip. */
export function embedSize(slot: EmbedSlot | undefined, tw: number, th: number): ShapeSize {
  const { width: w, height: h } = framedSize(slot ?? null, { width: tw, height: th });
  // The title is centred in its strip.
  return { w, h, dy: th > 0 ? -h / 2 + titleStrip(th) / 2 : 0 };
}
