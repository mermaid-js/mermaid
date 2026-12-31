// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
import { drawCoreText } from './core-text.ts';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { resolveEmoji } from '../emoji.ts';
import type { MeasuredFragmentText } from '../layout/measure.ts';
import type { FragmentLayout, FragmentSectionLayout } from '../layout/types.ts';
import { drawFragmentIcon } from './icons/fragment.ts';
import type { ZenumlPaints } from './paint.ts';

import { fragmentNumberInset, FRAGMENT_TAB_HEIGHT as HEADER_HEIGHT } from '../layout/frame-tab.ts';
import { drawFrameTab } from './frame-tab.ts';

/** Content-width tab from the Core fragment header. The outline is drawn by the caller. */
export function drawFragmentHeader(w: SvgWriter, f: FragmentLayout, paint: ZenumlPaints): void {
  const { x, y } = f.tabRect;
  drawFrameTab(
    w,
    f.tabRect,
    {
      class: 'zenuml-fragment-header',
      fill: paint.fragment.fill,
      'fill-opacity': paint.fragment.tab.fillOpacity,
    },
    { class: 'zenuml-fragment-header-rule', stroke: paint.fragment.tab.rule },
    f.fragment === 'opt' ? 0 : 3
  );
  const widthOfNumber = f.numberWidth ?? 0;
  const numberInset = fragmentNumberInset(f.number, f.numberWidth);
  const titleY = y + HEADER_HEIGHT / 2 - 0.5;
  if (f.number !== undefined) {
    w.leaf('rect', {
      class: 'zenuml-fragment-number-badge',
      x: x + 4,
      y: y + (HEADER_HEIGHT - 17) / 2,
      width: widthOfNumber + 8,
      height: 16,
      rx: 2,
      fill: paint.sequence,
      'fill-opacity': paint.fragment.tab.badgeOpacity,
    });
    w.open('text', {
      class: 'zenuml-fragment-number',
      x: x + 8,
      y: titleY - 0.5,
      fill: paint.fragment.tab.number,
      'font-size': 12,
      'dominant-baseline': 'central',
    });
    w.text(f.number);
    w.close();
  }

  drawFragmentIcon(w, f.fragment, x + 4 + numberInset, y, paint.fragment.tab.text);
  const label = f.svgTabLabel!;
  w.open('text', {
    class: 'zenuml-fragment-tab-label',
    'data-id': f.ast,
    x: x + 26 + numberInset,
    y: titleY - 1.5,
    'font-size': label.fontSize,
    fill: paint.fragment.tab.text,
    'dominant-baseline': 'central',
  });
  w.text(label.text);
  w.close();
}

// From ZenUML Core src/svg/components/fragment.ts.
function drawGuard(
  w: SvgWriter,
  x: number,
  baseline: number,
  text: string,
  paint: ZenumlPaints,
  keyword?: MeasuredFragmentText
): void {
  w.open('g', { class: 'guard-row' });
  if (keyword) {
    w.open('text', {
      x,
      y: baseline,
      fill: paint.sequence,
      'font-size': keyword.fontSize,
      class: 'guard-keyword',
    });
    w.text(keyword.text);
    w.close();
  }
  if (text) {
    w.open('text', {
      x: keyword ? x + keyword.width + 4 : x,
      y: baseline,
      fill: paint.message.text,
      class: 'fragment-condition',
    });
    w.text(resolveEmoji(text));
    w.close();
  }
  w.close();
}

export function drawFragmentGuard(w: SvgWriter, f: FragmentLayout, paint: ZenumlPaints): void {
  if (!f.guardCondition) return;
  const baseline = (f.headerY ?? f.rect.y + 1) + HEADER_HEIGHT + 19;
  drawGuard(w, f.rect.x + 5, baseline, f.guardCondition, paint, f.guardHeading);
}

export function drawCoreFragmentSection(
  w: SvgWriter,
  f: FragmentLayout,
  section: FragmentSectionLayout,
  paint: ZenumlPaints
): void {
  const x = f.rect.x + 5;
  const y = section.y;
  const { keyword } = section;
  w.leaf('line', {
    x1: f.rect.x + 1 + (section.contentInsetLeft ?? 0),
    y1: y + 0.5,
    x2: f.rect.x + f.rect.width - 1,
    y2: y + 0.5,
    stroke: paint.fragment.border,
    'stroke-width': 1,
    class: 'zenuml-fragment-divider fragment-separator',
  });
  if (f.fragment === 'alt') {
    drawGuard(w, x, y + 20, section.condition ?? '', paint, keyword);
    return;
  }
  if (!keyword || (section.kind !== 'catch' && section.kind !== 'finally')) return;
  const { width } = keyword;
  w.open('g', { class: 'fragment-section-dim' });
  const condition = section.kind === 'catch' ? (section.condition ?? '') : undefined;
  const backdropWidth = width + (condition === undefined ? 8 : (section.conditionWidth ?? 0) + 16);
  w.leaf('rect', { x: x - 4, y: y + 1, width: backdropWidth, height: 20, fill: paint.frame.fill });
  w.open('text', {
    x,
    y: y + 16,
    fill: paint.message.text,
    'font-size': keyword.fontSize,
    class: 'fragment-section-label fragment-section-keyword',
  });
  w.text(keyword.text);
  w.close();
  if (condition !== undefined) {
    drawCoreText(
      w,
      {
        x: x + width + 8,
        y: y + 16,
        fill: paint.message.text,
        class: 'fragment-section-label',
      },
      resolveEmoji(condition),
      paint.frame.header
    );
  }
  w.close();
}
