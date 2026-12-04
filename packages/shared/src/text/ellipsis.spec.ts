import { tableMeasurer, type FontKey, type Run } from '@mermaid-js/core/text';
import { describe, expect, it } from 'vitest';
import { truncateLineWithEllipsis } from './ellipsis.ts';

const FONT: FontKey = { family: 'sans-serif', size: 12, weight: 400 };

function textRun(text: string, style = 0): Run {
  return { text, style, width: tableMeasurer.width(text, FONT, style) };
}

describe('truncateLineWithEllipsis', () => {
  it('truncates a long run to the longest prefix that fits with a trailing ellipsis', () => {
    const full = textRun('a very long packet label');
    const room = full.width * 0.5;
    const [runs, width] = truncateLineWithEllipsis([full], room, FONT, tableMeasurer);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.text).toMatch(/…$/);
    expect(runs[0]!.text.length).toBeGreaterThan(1);
    expect(width).toBeLessThanOrEqual(room);
    expect(width).toBeCloseTo(runs[0]!.width, 6);
  });

  it('drops trailing runs (and box runs) until an earlier text run fits with an ellipsis', () => {
    const first = textRun('Alpha');
    const second = textRun(' BetaGamma');
    const room = first.width + 2;
    const [runs, width] = truncateLineWithEllipsis([first, second], room, FONT, tableMeasurer);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.text).toMatch(/^Alph.*…$/);
    expect(width).toBeLessThanOrEqual(room);
  });

  it('returns bare ellipsis when allowEmpty is false and empty line when allowEmpty is true', () => {
    const run = textRun('Hello');
    const [kept, keptWidth] = truncateLineWithEllipsis([run], 1, FONT, tableMeasurer, {
      allowEmpty: false,
    });
    expect(kept.map((r) => r.text)).toEqual(['…']);
    expect(keptWidth).toBe(tableMeasurer.width('…', FONT, 0));

    const [dropped, droppedWidth] = truncateLineWithEllipsis([run], 1, FONT, tableMeasurer, {
      allowEmpty: true,
    });
    expect(dropped).toEqual([]);
    expect(droppedWidth).toBe(0);
  });
});
