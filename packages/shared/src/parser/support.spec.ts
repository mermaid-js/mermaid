import { describe, expect, it } from 'vitest';
import { eofNote, eofRelated } from './support.ts';

describe('eofRelated and eofNote', () => {
  it('defaults to a zero-width range at the end of src', () => {
    const src = 'flowchart TD\n  A[open\n';
    expect(eofRelated(src)).toEqual({
      message: 'The text ends here.',
      range: { start: src.length, end: src.length },
    });
    expect(eofNote(src)).toEqual({
      related: [{ message: 'The text ends here.', range: { start: src.length, end: src.length } }],
    });
  });

  it('uses an explicit range when provided', () => {
    const range = { start: 10, end: 12 };
    expect(eofRelated('ignored', range)).toEqual({ message: 'The text ends here.', range });
    expect(eofNote('ignored', range)).toEqual({
      related: [{ message: 'The text ends here.', range }],
    });
  });
});
