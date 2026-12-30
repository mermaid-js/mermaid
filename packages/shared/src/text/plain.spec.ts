import { describe, expect, it } from 'vitest';
import type { MeasuredLabel, Run } from '@mermaid-js/core/text';
import { isPlainRun, plainLabelText } from './plain.ts';

const run = (extra: Partial<Run> = {}): Run => ({ text: 'Sales', style: 0, width: 30, ...extra });
const label = (...lines: Run[][]): MeasuredLabel => ({ lines }) as unknown as MeasuredLabel;
const LINK = { link: { href: 'https://example.com' } } as unknown as Partial<Run>;

describe('isPlainRun', () => {
  it('is true for text alone', () => {
    expect(isPlainRun(run())).toBe(true);
  });

  it.each([{ bold: true }, { italic: true }, { underline: true }, { strike: true }, LINK])(
    'is false for %o',
    (extra) => {
      expect(isPlainRun(run(extra))).toBe(false);
    }
  );

  it('lets bold and italic through with allowEmphasis, and nothing else', () => {
    expect(isPlainRun(run({ bold: true, italic: true }), { allowEmphasis: true })).toBe(true);
    expect(isPlainRun(run({ bold: true, ...LINK }), { allowEmphasis: true })).toBe(false);
    expect(isPlainRun(run({ strike: true }), { allowEmphasis: true })).toBe(false);
  });
});

describe('plainLabelText', () => {
  it('is the text of one plain run', () => {
    expect(plainLabelText(label([run()]))).toBe('Sales');
  });

  it('is undefined for a linked run, several runs, several lines and an empty label', () => {
    expect(plainLabelText(label([run(LINK)]))).toBeUndefined();
    expect(plainLabelText(label([run(), run()]))).toBeUndefined();
    expect(plainLabelText(label([run()], [run()]))).toBeUndefined();
    expect(plainLabelText(label())).toBeUndefined();
    expect(plainLabelText(label([]))).toBeUndefined();
  });
});
