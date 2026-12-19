/**
 * An embedded diagram's frame (ADR-15), the same in every host: the host node's own filled and
 * stroked outline as a frame, an optional title band in the host's fill at the top, an opaque
 * inset canvas panel (inset 8 px, concentric corner radius `max(0, hostRadius - 8)`), and the
 * inner diagram's own `<svg>` at its natural size. Hosts measure the title, lay the box out as
 * a node and draw the title.
 */
import type { EmbeddedDiagram, EmbeddedText } from '../pipeline/types.ts';
import { translate } from './path.ts';
import type { Attrs, Paint } from './types.ts';
import type { SvgWriter } from './writer.ts';

/** Space between the host outline and the inset canvas panel (left, right, bottom, and untitled top). */
const INSET = 8;
/** Space above and below the title in its band. */
const TITLE_PAD = 6;
/** The stand-in's inner size when no block was drawn (the plugin called without `mermaid`). */
const STAND_IN = { width: 120, height: 60 };

interface Measured {
  readonly width: number;
  readonly height: number;
}

/** Plain number or explicit `px` length; other CSS units (`%`, `em`, `rem`) return 0. */
const PX_LENGTH = /^\s*(\d+(?:\.\d+)?)(?:px)?\s*$/i;

/** Numeric radius in px from a host's `rx` attribute (theme number or px `style rx`), else 0. */
function radiusPx(rx: Attrs['rx']): number {
  if (typeof rx === 'number') return Number.isFinite(rx) ? rx : 0;
  const m = typeof rx === 'string' ? PX_LENGTH.exec(rx) : null;
  return m ? Number(m[1]) : 0;
}

/** The height of the title band for a title `th` high; none for an untitled block. */
export const titleStrip = (th: number): number => (th > 0 ? th + 2 * TITLE_PAD : 0);

/** The box of a block holding `inner` (`null`: a stand-in), with its `title`, in px. */
export function framedSize(inner: EmbeddedDiagram | null, title: Measured): Measured {
  const { width, height } = inner ?? STAND_IN;
  const strip = titleStrip(title.height);
  return {
    width: Math.max(width, title.width) + 2 * INSET,
    height: strip > 0 ? strip + height + INSET : height + 2 * INSET,
  };
}

/**
 * Draws the block `size` centred on (0, 0): `frame` paints the outer host node (fill, stroke,
 * corner radius, shadow, author style); when `panel` is given, it fills the opaque inset canvas
 * panel behind `inner`'s root (concentric corners, `max(0, rx - 8)`). Returns the y of the
 * title's centre.
 */
export function drawFramed(
  w: SvgWriter,
  size: Measured,
  th: number,
  inner: EmbeddedDiagram | null,
  frame: Attrs,
  panel?: Paint
): number {
  const { width, height } = size;
  const top = -height / 2;
  w.outline('node', 'rect', { x: -width / 2, y: top, width, height, ...frame });
  const s = titleStrip(th);
  const panelTop = top + (s > 0 ? s : INSET);
  const panelWidth = width - 2 * INSET;
  const panelHeight = height / 2 - INSET - panelTop;
  const panelRx = Math.max(0, radiusPx(frame.rx) - INSET);
  if (panel !== undefined && panelWidth > 0 && panelHeight > 0) {
    w.leaf('rect', {
      class: 'embed-panel',
      x: -width / 2 + INSET,
      y: panelTop,
      width: panelWidth,
      height: panelHeight,
      rx: panelRx > 0 ? panelRx : undefined,
      fill: panel,
      stroke: 'none',
    });
  }
  if (inner) {
    w.open('g', { class: 'embedded', transform: translate(-inner.width / 2, panelTop) });
    w.embed(inner.svg);
    w.close();
  }
  return top + s / 2;
}

/**
 * A block's box in cells (text output): a border, the title rows and a divider under them when
 * there is a title, and the inner text with `pad` cells round it. A titled box is tall enough
 * that its middle row, where a sideways edge meets it, is below the divider.
 */
export function embedTextSize(
  inner: EmbeddedText,
  title: { width: number; rows: number },
  pad: { x: number; y: number }
): { w: number; h: number } {
  const strip = title.width > 0 ? title.rows + 1 : 0;
  const h = strip + inner.rows + 2 * (pad.y + 1);
  return {
    w: Math.max(inner.columns, title.width) + 2 * (pad.x + 1),
    h: strip > 0 ? Math.max(h, 2 * strip + 3) : h,
  };
}
