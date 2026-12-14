import { drawCoreText } from './core-text.ts';
import {
  checkColor,
  ROUNDED_TOP_CLIP_STYLE,
  SMALL_CAPS_STYLE,
  type SvgWriter,
} from '@mermaid-js/core/svg';
import { resolveEmoji } from '../emoji.ts';
import type { FragmentLayout, FragmentSectionLayout } from '../layout/types.ts';
import { drawFragmentIcon } from './fragment-icons.ts';
import type { ZenumlPaints } from './paint.ts';

const HEADER_HEIGHT = 25;

/** Port of the horizontal Core fragment header. The outline is drawn by the caller. */
export function drawFragmentHeader(w: SvgWriter, f: FragmentLayout, paint: ZenumlPaints): void {
  const x = f.rect.x + 1;
  const y = f.headerY ?? f.rect.y + 1;
  const width = f.rect.width - 2;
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
      style: f.fragment === 'opt' ? undefined : ROUNDED_TOP_CLIP_STYLE,
    },
    'full'
  );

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
      style: SMALL_CAPS_STYLE,
      'dominant-baseline': 'central',
    },
    'full'
  );
  w.text(f.customTitle ? f.tabLabel : f.tabLabel.charAt(0).toUpperCase() + f.tabLabel.slice(1));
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
        fill: paint.sequence,
        style: SMALL_CAPS_STYLE,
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
  const baseline = (f.headerY ?? f.rect.y + 1) + HEADER_HEIGHT + 19;
  drawGuard(w, f.rect.x + 5, baseline, f.guardCondition, paint, {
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
      x1: f.rect.x + 1 + (section.contentInsetLeft ?? 0),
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
      style: SMALL_CAPS_STYLE,
      class: 'fragment-section-label fragment-section-keyword',
    },
    'full'
  );
  w.text(section.kind);
  w.close();
  if (condition !== undefined) {
    drawCoreText(
      w,
      {
        x: x + width + 8,
        y: y + 16,
        fill: paint.fragment.text,
        class: 'fragment-section-label',
      },
      resolveEmoji(condition)
    );
  }
  w.close();
}
