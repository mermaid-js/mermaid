import { describe, expect, it } from 'vitest';
import { checkStyle } from '@mermaid-js/core/svg';
import { Style, type MeasuredLabel } from '@mermaid-js/core/text';
import {
  droppedStyleKeys,
  flatRuns,
  markRuns,
  ownerFor,
  titleMarker,
  type StyleCells,
} from './styles.ts';

type Mark = [number, number, number, unknown];
const recorder = () => {
  const marks: Mark[] = [];
  const mark: StyleCells = (x, y, width, owner) => marks.push([x, y, width, owner]);
  return { marks, mark };
};
const label = (lines: MeasuredLabel['lines']): MeasuredLabel => ({
  lines,
  indents: lines.map(() => 0),
  widths: lines.map(() => 0),
  width: 0,
  lineHeight: 1,
  height: lines.length,
  baseline: 1,
});

describe('ascii label styles', () => {
  it('italicises an oblique label, like italic (#9364)', () => {
    expect(ownerFor('label', checkStyle(['font-style:oblique'])).style?.italic).toBe(true);
    expect(ownerFor('label', checkStyle(['font-style:italic'])).style?.italic).toBe(true);
    expect(ownerFor('label', checkStyle(['font-style:normal'])).style?.italic).toBeUndefined();
    expect(ownerFor('label', checkStyle([])).style?.italic).toBeUndefined();
  });

  it('does not report oblique as a dropped style (#9364)', () => {
    expect(droppedStyleKeys(checkStyle(['font-style:oblique']), false)).toEqual([]);
    expect(droppedStyleKeys(checkStyle(['font-style:italic']), false)).toEqual([]);
    expect(droppedStyleKeys(checkStyle(['font-style:normal']), false)).toEqual([]);
  });

  it('flattens two lines, trimming the ends and optionally collapsing gaps', () => {
    const lines = [
      [{ text: '  a ', style: Style.Bold, width: 4 }],
      [{ text: ' b  ', style: Style.Italic, width: 4 }],
    ];
    expect(flatRuns(lines, false)).toEqual([
      { text: 'a', style: Style.Bold },
      { text: ' ', style: Style.Bold },
      { text: ' ', style: 0 },
      { text: ' ', style: Style.Italic },
      { text: 'b', style: Style.Italic },
    ]);
    expect(flatRuns(lines, true)).toEqual([
      { text: 'a', style: Style.Bold },
      { text: ' ', style: Style.Bold },
      { text: 'b', style: Style.Italic },
    ]);
    expect(flatRuns([[{ text: '  ', style: 0, width: 2 }]], true)).toEqual([]);
  });

  it('clips markRuns at the room and marks a title zero-width break', () => {
    const { marks, mark } = recorder();
    markRuns(
      mark,
      3,
      4,
      [
        { text: 'ab', style: Style.Bold },
        { text: 'cd', style: 0 },
        { text: 'ef', style: 0 },
      ],
      3
    );
    markRuns(mark, 0, 0, [{ text: 'x\u200b', style: 0 }], Infinity, { title: true });
    expect(marks.map(([x, y, width]) => [x, y, width])).toEqual([
      [3, 4, 2],
      [5, 4, 1],
      [0, 0, 1],
      [1, 0, 0],
    ]);
    expect(marks[0]![3]).toMatchObject({ style: { bold: true } });
  });

  it('marks a wrapped title through gaps, zero-width breaks and unmatched text', () => {
    const { marks, mark } = recorder();
    const marker = titleMarker(
      mark,
      label([
        [
          { text: 'Hello\u200bworld  ', style: Style.Bold, width: 12 },
          { text: 'again', style: Style.Italic, width: 5 },
        ],
      ]),
      2
    );
    expect(marker).toBeDefined();
    marker!('Hello\u200bworld again!', 3, 1);
    expect(marks.map(([x, y, width]) => [x, y, width])).toEqual([
      [0, 3, 3],
      [3, 3, 5],
      [8, 3, 0],
      [8, 3, 5],
      [13, 3, 1],
      [14, 3, 5],
      [19, 3, 1],
    ]);
    expect(marks[1]![3]).toMatchObject({ style: { bold: true } });
    expect(marks[5]![3]).toMatchObject({ style: { italic: true } });
    expect(marks[6]![3]).toEqual({ role: 'label' });
    expect(titleMarker(undefined, label([]), 0)).toBeUndefined();
    expect(titleMarker(mark, undefined, 0)).toBeUndefined();
  });
});
