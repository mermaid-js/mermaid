import { describe, expect, it } from 'vitest';
import { errorFromDiagnostics, MermaidError } from './errors.ts';

describe('EOF diagnostic range clamping in errorFromDiagnostics and MermaidError', () => {
  it('clamps an EOF diagnostic on a trailing-newline diagram across line, column, offset, diagnostics and message', () => {
    const src = 'flowchart TD\n  A --> B\n  B -->\n';
    const err = errorFromDiagnostics(src, [
      {
        severity: 'error',
        code: 'UNEXPECTED_TOKEN',
        message: 'Expected a node id, got the end of the diagram.',
        range: { start: src.length, end: src.length },
        expected: ['a node id'],
      },
    ])!;
    expect(err.line).toBe(3);
    expect(err.column).toBe(8);
    expect(err.offset).toBe(src.length - 1);
    expect(err.length).toBe(0);
    expect(err.diagnostics[0]!.range).toEqual({ start: src.length - 1, end: src.length - 1 });
    expect(err.message).toBe(
      [
        'Error at line 3, column 8: Expected a node id, got the end of the diagram.',
        '3 |   B -->',
        '  |        ^',
        'Expected: a node id',
      ].join('\n')
    );
  });

  it('clamps EOF related ranges on diagnostics stored in MermaidError', () => {
    const src = 'flowchart TD\n  A[one\n  B --> C\n';
    const err = errorFromDiagnostics(src, [
      {
        severity: 'error',
        code: 'UNCLOSED',
        message: 'Unclosed node label.',
        range: { start: 16, end: 17 },
        related: [
          { message: 'The text ends here.', range: { start: src.length, end: src.length } },
        ],
      },
    ])!;
    expect(err.line).toBe(2);
    expect(err.column).toBe(4);
    expect(err.diagnostics[0]!.related).toEqual([
      { message: 'The text ends here.', range: { start: src.length - 1, end: src.length - 1 } },
    ]);
    expect(err.message).toContain('Note at line 3, column 10: The text ends here.');
  });

  it('clamps whitespace-only and comment-only zero-width EOF errors on MermaidError', () => {
    const blank = '  \n';
    const e1 = new MermaidError('UNSUPPORTED_DIAGRAM', 'No diagram type detected.', {
      source: blank,
      offset: blank.length,
    });
    expect(e1.offset).toBe(0);
    expect(e1.line).toBe(1);
    expect(e1.column).toBe(1);

    const comment = '%% comment\n';
    const e2 = new MermaidError('UNSUPPORTED_DIAGRAM', 'No diagram type detected.', {
      source: comment,
      offset: comment.length,
    });
    expect(e2.offset).toBe(comment.length - 1);
    expect(e2.line).toBe(1);
    expect(e2.column).toBe(11);
  });

  it('clamps diagnostics and EOF related ranges when constructing MermaidError directly', () => {
    const src = 'pie\n  "a": \n';
    const err = new MermaidError('SYNTAX', 'msg', {
      source: src,
      offset: src.length,
      diagnostics: [
        {
          severity: 'error',
          code: 'UNEXPECTED_TOKEN',
          message: 'Expected a number, got the end of the text.',
          range: { start: src.length, end: src.length },
          related: [
            { message: 'The text ends here.', range: { start: src.length, end: src.length } },
          ],
        },
      ],
    });
    expect(err.offset).toBe(11);
    expect(err.line).toBe(2);
    expect(err.column).toBe(8);
    expect(err.diagnostics[0]!.range).toEqual({ start: 11, end: 11 });
    expect(err.diagnostics[0]!.related).toEqual([
      { message: 'The text ends here.', range: { start: 11, end: 11 } },
    ]);
  });
});
