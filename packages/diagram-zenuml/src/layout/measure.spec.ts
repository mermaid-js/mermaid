import { expect, it } from 'vitest';
import { pxProfile } from '@mermaid-js/core/layout';
import { tableMeasurer, type FontKey } from '@mermaid-js/core/text';
import { coreTextWidth, type ZenumlLayoutContext } from './measure.ts';

it('measures trimmed whole strings and rounds only the column-gap advance', () => {
  const font: FontKey = { family: 'IBM Plex Sans, Helvetica', size: 15, weight: 400 };
  const measurer = {
    ...tableMeasurer,
    width: (text: string) => {
      expect(text).toBe('Hi 中文 👩🏽‍💻\nSecond line');
      return 102.7998046875;
    },
  };
  const ctx = { measurer, units: pxProfile } as ZenumlLayoutContext;
  const text = '  Hi 中文 👩🏽‍💻\nSecond line ';
  expect(coreTextWidth(text, font, ctx, 'svg')).toBe(102.7998046875);
  expect(coreTextWidth(text, font, ctx, 'column-gap')).toBe(103);
  expect(coreTextWidth('  \n', font, ctx, 'svg')).toBe(0);
});
