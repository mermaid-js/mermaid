import type { SvgWriter } from '@mermaid-js/core/svg';
import { checkColor } from '@mermaid-js/core/svg';
import { resolveEmoji } from '../emoji.ts';
import type { FragmentLayout, FragmentSectionLayout } from '../layout/types.ts';
import { drawFragmentIcon } from './fragment-icons.ts';
import type { ZenumlPaints } from './paint.ts';

const HEADER_HEIGHT = 25;
const HEADER_RADIUS = 4;

/** Port of the horizontal Core fragment header. The outline is drawn by the caller. */
export function drawFragmentHeader(w: SvgWriter, f: FragmentLayout, paint: ZenumlPaints): void {
  const x = f.rect.x + 1;
  const y = f.headerY ?? f.rect.y + 1;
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

// From ZenUML Core src/svg/components/fragment.ts.
// Copyright (c) 2022 Peng Xiao. MIT license, see ../../LICENSE-ZENUML-CORE.
function drawGuard(
  w: SvgWriter,
  x: number,
  baseline: number,
  text: string,
  paint: ZenumlPaints,
  guard: { keyword?: string; width?: number }
): void {
  const { keyword, width: keywordWidth = 0 } = guard;
  w.open('g', { class: 'guard-row' });
  if (keyword) {
    w.open(
      'text',
      {
        x,
        y: baseline,
        fill: paint.actor.text,
        'font-variant-caps': 'all-small-caps',
        'font-size': 12,
        class: 'guard-keyword',
      },
      'full'
    );
    w.text(keyword);
    w.close();
  }
  if (text) {
    w.open(
      'text',
      {
        x: keyword ? x + keywordWidth + 4 : x,
        y: baseline,
        fill: paint.fragment.text,
        opacity: 0.65,
        class: 'fragment-condition',
      },
      'full'
    );
    w.text(resolveEmoji(text));
    w.close();
  }
  w.close();
}

export function drawFragmentGuard(w: SvgWriter, f: FragmentLayout, paint: ZenumlPaints): void {
  if (!f.guardCondition) return;
  drawGuard(w, f.rect.x + 5, f.rect.y + HEADER_HEIGHT + 20, f.guardCondition, paint, {
    keyword: f.guardKeyword,
    width: f.guardKeywordWidth,
  });
}

export function drawCoreFragmentSection(
  w: SvgWriter,
  f: FragmentLayout,
  section: FragmentSectionLayout,
  paint: ZenumlPaints
): void {
  const x = f.rect.x + 5;
  const y = section.y;
  const width = section.keywordWidth ?? 0;
  w.leaf(
    'line',
    {
      x1: f.rect.x + 1,
      y1: y + 0.5,
      x2: f.rect.x + f.rect.width - 1,
      y2: y + 0.5,
      stroke: checkColor('#e5e7eb'),
      'stroke-width': 1,
      'shape-rendering': 'crispEdges',
      class: 'zenuml-fragment-divider fragment-separator',
    },
    'full'
  );
  if (f.fragment === 'alt') {
    drawGuard(w, x, y + 20, section.condition ?? '', paint, { keyword: section.kind, width });
    return;
  }
  if (section.kind !== 'catch' && section.kind !== 'finally') return;
  w.open('g', { class: 'fragment-section-dim', opacity: 0.65 });
  const condition = section.kind === 'catch' ? (section.condition ?? '') : undefined;
  const backdropWidth = width + (condition === undefined ? 8 : (section.conditionWidth ?? 0) + 16);
  w.leaf(
    'rect',
    { x: x - 4, y: y + 1, width: backdropWidth, height: 20, fill: paint.frame.fill },
    'full'
  );
  w.open(
    'text',
    {
      x,
      y: y + 16,
      fill: paint.fragment.text,
      'font-variant-caps': 'all-small-caps',
      class: 'fragment-section-label fragment-section-keyword',
    },
    'full'
  );
  w.text(section.kind);
  w.close();
  if (condition) {
    w.open(
      'text',
      {
        x: x + width + 8,
        y: y + 16,
        fill: paint.fragment.text,
        class: 'fragment-section-label',
      },
      'full'
    );
    w.text(resolveEmoji(condition));
    w.close();
  }
  w.close();
}
