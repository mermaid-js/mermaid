import { translate, type Attrs, type SvgWriter } from '@mermaid-js/core/svg';
import { CORE_FRAME_HEADER } from '../layout/metrics.ts';

/**
 * Core text lives in the content coordinate system, below the frame header.
 * The browser reports an empty text element's bounding box at that system's
 * origin, independent of the explicit x and y text attributes.
 */
export function drawCoreText(
  w: SvgWriter,
  attrs: Attrs & { readonly y: number },
  text: string
): void {
  w.open(
    'text',
    text === ''
      ? {
          ...attrs,
          y: attrs.y - CORE_FRAME_HEADER,
          transform: translate(0, CORE_FRAME_HEADER),
        }
      : attrs,
    'full'
  );
  w.text(text);
  w.close();
}
