import type { SvgWriter } from '@mermaid-js/core/svg';
import type { FragmentLayout } from '../layout/types.ts';
import { drawFragmentIcon } from './fragment-icons.ts';
import type { ZenumlPaints } from './paint.ts';

const HEADER_HEIGHT = 25;
const HEADER_RADIUS = 4;

/** Port of the horizontal Core fragment header. The outline is drawn by the caller. */
export function drawFragmentHeader(w: SvgWriter, f: FragmentLayout, paint: ZenumlPaints): void {
  const x = f.rect.x + 1;
  const y = f.rect.y + 1;
  const width = f.rect.width - 2;
  const right = x + width;
  const radius = Math.min(HEADER_RADIUS, width / 2);

  if (f.fragment === 'opt') {
    w.leaf(
      'rect',
      {
        class: 'zenuml-fragment-header',
        x,
        y,
        width,
        height: HEADER_HEIGHT,
        fill: paint.fragment.fill,
        'fill-opacity': 0.498,
        'shape-rendering': 'crispEdges',
      },
      'full'
    );
  } else {
    const d = w
      .path()
      .moveTo(x, y + radius)
      .arcTo(radius, radius, 0, false, true, x + radius, y)
      .lineTo(right - radius, y)
      .arcTo(radius, radius, 0, false, true, right, y + radius)
      .lineTo(right, y + HEADER_HEIGHT)
      .lineTo(x, y + HEADER_HEIGHT)
      .close()
      .done();
    w.leaf('path', {
      class: 'zenuml-fragment-header',
      d,
      fill: paint.fragment.fill,
      'fill-opacity': 0.498,
    });
  }

  const widthOfNumber = f.numberWidth ?? 0;
  const numberInset = f.number === undefined ? 0 : widthOfNumber + 14;
  const titleY = y + HEADER_HEIGHT / 2 - 0.5;
  if (f.number !== undefined) {
    w.leaf(
      'rect',
      {
        class: 'zenuml-fragment-number-badge',
        x: x + 4,
        y: y + (HEADER_HEIGHT - 17) / 2,
        width: widthOfNumber + 8,
        height: 16,
        rx: 2,
        fill: paint.sequence,
        'fill-opacity': 0.1,
      },
      'full'
    );
    w.open(
      'text',
      {
        class: 'zenuml-fragment-number',
        x: x + 8,
        y: titleY - 0.5,
        fill: paint.sequence,
        'font-size': 12,
        'dominant-baseline': 'central',
      },
      'full'
    );
    w.text(f.number);
    w.close();
  }

  drawFragmentIcon(w, f.fragment, x + 4 + numberInset, y, paint.fragment.text);
  w.open(
    'text',
    {
      class: 'zenuml-fragment-tab-label',
      'data-id': f.ast,
      x: x + 26 + numberInset,
      y: titleY - 1.5,
      fill: paint.fragment.text,
      'font-variant-caps': 'all-small-caps',
      'dominant-baseline': 'central',
    },
    'full'
  );
  w.text(f.tabLabel.charAt(0).toUpperCase() + f.tabLabel.slice(1));
  w.close();
}

/** The same inline gap as Core, relying on the browser's small-caps advance. */
export function drawFragmentGuard(w: SvgWriter, f: FragmentLayout, paint: ZenumlPaints): void {
  if (f.guardCondition === undefined) return;
  w.open(
    'text',
    {
      class: 'zenuml-fragment-guard',
      'data-id': f.ast,
      x: f.rect.x + 5,
      y: f.rect.y + 1 + HEADER_HEIGHT + 19,
    },
    'full'
  );
  if (f.guardKeyword !== undefined) {
    w.open('tspan', {
      'font-variant-caps': 'all-small-caps',
      'font-size': 12,
      fill: paint.actor.text,
    });
    w.text(f.guardKeyword);
    w.close();
  }
  w.open('tspan', {
    dx: f.guardKeyword === undefined ? 0 : 4,
    fill: paint.fragment.text,
    opacity: 0.65,
  });
  w.text(f.guardCondition);
  w.close();
  w.close();
}
