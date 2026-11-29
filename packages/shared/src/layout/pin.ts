/**
 * `@mermaid-js/shared/layout/pin`: an author's pin as `LayoutNode.pin` (D784). The only code that
 * knows what the syntax's `x` and `y` mean; every diagram that reads pins calls it.
 */
import type { Size } from '@mermaid-js/core/layout';

/** A pin as an author writes it (`A@{ x: 40, y: 120 }`), in absolute diagram pixels. */
export interface PinValues {
  readonly x: number;
  readonly y: number;
}

/**
 * Whether `x` and `y` name the node's top-left corner (true) or its centre (false). D784 keeps
 * the corner, as D2 and TALA do, until it is settled before beta.
 */
export const PIN_IS_CORNER = true;

/**
 * The pinned centre (`LayoutNode.pin`) of a node of measured `size` pinned at `values`. With
 * `corner` (default {@link PIN_IS_CORNER}) the values are the box's top-left corner.
 */
export function pinFor(
  values: PinValues,
  size: Size,
  corner: boolean = PIN_IS_CORNER
): { x: number; y: number } {
  return corner
    ? { x: values.x + size.width / 2, y: values.y + size.height / 2 }
    : { x: values.x, y: values.y };
}
