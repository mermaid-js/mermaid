// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
import { checkedPathData } from './glyph.ts';
// Derived from ZenUML Core src/svg/components/return.ts.
import type { Attrs, Paint, SvgWriter } from '@mermaid-js/core/svg';

const returnPaths = [
  'M256 0C114.84 0 0 114.84 0 256s114.84 256 256 256 256-114.84 256-256S397.16 0 256 0Zm0 469.33c-117.63 0-213.33-95.7-213.33-213.33S138.37 42.67 256 42.67 469.33 138.37 469.33 256 373.63 469.33 256 469.33Z',
  'M288 192h-87.16l27.58-27.58a21.33 21.33 0 1 0-30.17-30.17l-64 64a21.33 21.33 0 0 0 0 30.17l64 64a21.33 21.33 0 0 0 30.17-30.17l-27.58-27.58H288a53.33 53.33 0 0 1 0 106.67h-32a21.33 21.33 0 0 0 0 42.66h32a96 96 0 0 0 0-192Z',
];

export function drawReturnIcon(
  w: SvgWriter,
  iconX: number,
  iconY: number,
  iconSize: number,
  color: Paint,
  filter?: Attrs['filter']
): void {
  w.open('svg', {
    x: iconX,
    y: iconY,
    width: iconSize,
    height: iconSize,
    viewBox: [0, 0, 512, 512],
    filter,
  });
  for (const data of returnPaths) {
    w.leaf('path', { d: checkedPathData(data), class: 'return-icon', fill: color });
  }
  w.close();
}
