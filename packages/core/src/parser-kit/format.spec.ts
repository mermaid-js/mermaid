import { describe, expect, it } from 'vitest';
import { formatDiagnostic } from './index.ts';

describe('formatDiagnostic', () => {
  it('shows the line with a caret under the range, the expectations and related ranges', () => {
    const src = 'flowchart TD\n  A[one\n  B --> C\n';
    const text = formatDiagnostic(src, {
      severity: 'error',
      code: 'UNCLOSED',
      message: 'Unclosed node label.',
      range: { start: 16, end: 17 },
      expected: ['`]`'],
      related: [{ message: 'The text ends here.', range: { start: src.length, end: src.length } }],
    });
    expect(text).toBe(
      [
        'Error at line 2, column 4: Unclosed node label.',
        '2 |   A[one',
        '  |    ^',
        'Expected: `]`',
        'Note at line 3, column 10: The text ends here.',
        '3 |   B --> C',
        '  |          ^',
      ].join('\n')
    );
  });

  it('clamps an EOF diagnostic on a trailing-newline diagram to the end of the last content line', () => {
    const src = 'flowchart TD\n  A --> B\n  B -->\n';
    const text = formatDiagnostic(src, {
      severity: 'error',
      code: 'UNEXPECTED',
      message: 'Expected a node id, got the end of the diagram.',
      range: { start: src.length, end: src.length },
      expected: ['a node id'],
    });
    expect(text).toBe(
      [
        'Error at line 3, column 8: Expected a node id, got the end of the diagram.',
        '3 |   B -->',
        '  |        ^',
        'Expected: a node id',
      ].join('\n')
    );
  });

  it('keeps the caret on the line with CRLF breaks and clips ranges to the line', () => {
    const src = 'a\r\nbcd\r\ne';
    const text = formatDiagnostic(src, {
      severity: 'warning',
      code: 'X',
      message: 'm',
      range: { start: 4, end: 9 },
    });
    expect(text).toBe(['Warning at line 2, column 2: m', '2 | bcd', '  |  ^^'].join('\n'));
  });
});
