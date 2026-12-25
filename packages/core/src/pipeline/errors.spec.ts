import { describe, expect, it } from 'vitest';
import { LimitError } from '../limits/index.ts';
import type { Diagnostic } from '../parser-kit/diagnostics.ts';
import {
  errorFromDiagnostics,
  MermaidError,
  NotLoadedError,
  UnsupportedFormatError,
} from './errors.ts';

function diag(
  overrides: Partial<Diagnostic> & Pick<Diagnostic, 'code' | 'message' | 'range'>
): Diagnostic {
  return { severity: 'error', ...overrides };
}

describe('MermaidError.shortMessage (D947, #9346)', () => {
  it('equals diagnostics[0].message for syntax, semantic and parser-limit errors while keeping message multi-line', () => {
    const src = 'flowchart TD\n  A[one\n  B --> C\n';
    const syntax = errorFromDiagnostics(src, [
      diag({
        code: 'UNCLOSED',
        message: 'Unclosed node label: missing `]`.',
        range: { start: 16, end: 17 },
      }),
    ])!;
    expect(syntax.code).toBe('SYNTAX');
    expect(syntax.shortMessage).toBe('Unclosed node label: missing `]`.');
    expect(syntax.shortMessage).toBe(syntax.diagnostics[0]!.message);
    expect(syntax.message).toContain('\n');
    expect(syntax.message).toMatch(/^Error at line 2, column 4: /);

    const semantic = errorFromDiagnostics('flowchart LR\n  A@{ shape: nope }\n', [
      diag({
        code: 'UNKNOWN_SHAPE',
        message: 'Unknown shape "nope".',
        range: { start: 26, end: 30 },
      }),
    ])!;
    expect(semantic.code).toBe('SEMANTIC');
    expect(semantic.shortMessage).toBe('Unknown shape "nope".');
    expect(semantic.shortMessage).toBe(semantic.diagnostics[0]!.message);
    expect(semantic.message).toContain('\n');

    // When a limit diagnostic is promoted ahead of earlier syntax errors, shortMessage uses the promoted primary diagnostic.
    const limit = errorFromDiagnostics(src, [
      diag({
        code: 'UNCLOSED',
        message: 'Unclosed node label.',
        range: { start: 16, end: 17 },
      }),
      diag({
        code: 'EDGE_LIMIT',
        message: 'Too many edges: limit is 10.',
        range: { start: 24, end: 27 },
      }),
    ])!;
    expect(limit.code).toBe('LIMIT');
    expect(limit.limit).toBe('maxEdges');
    expect(limit.shortMessage).toBe('Too many edges: limit is 10.');
    expect(limit.shortMessage).toBe(limit.diagnostics[0]!.message);
    expect(limit.message).toContain('(1 more error)');
  });

  it('uses diagnostics[0].message even when it is empty', () => {
    const err = new MermaidError('SYNTAX', 'Formatted header\n2 | bad', {
      diagnostics: [diag({ code: 'EMPTY', message: '', range: { start: 0, end: 0 } })],
    });
    expect(err.shortMessage).toBe('');
  });

  it('joins the lines of a diagnostics[0].message that holds line breaks', () => {
    for (const [message, short] of [
      [
        'Unclosed label: the ` --\n` has no closing arrow.',
        'Unclosed label: the ` -- ` has no closing arrow.',
      ],
      ['First line.\r\n  Second line.\rThird line.', 'First line. Second line. Third line.'],
      ['Ends with a break.\n', 'Ends with a break. '],
      ['\n  Starts with a break.', ' Starts with a break.'],
      ['Spaces before  \n  a break.', 'Spaces before   a break.'],
      ['First\u2028Second\u2029Third', 'First Second Third'],
      ['  No break, spaces kept.  ', '  No break, spaces kept.  '],
    ] as const) {
      const err = new MermaidError('SYNTAX', 'Formatted header\n2 | bad', {
        diagnostics: [diag({ code: 'X', message, range: { start: 0, end: 0 } })],
      });
      expect(err.shortMessage).toBe(short);
      expect(err.diagnostics[0]!.message).toBe(message);
    }
  });

  it('returns the first line of message before any LF, CRLF, CR, U+2028 or U+2029 when diagnostics is empty', () => {
    const lf = new MermaidError(
      'UNSUPPORTED_DIAGRAM',
      'No diagram type detected matching given configuration for text: foo\nTo use a plugin, call registerPlugins().'
    );
    expect(lf.diagnostics).toEqual([]);
    expect(lf.shortMessage).toBe(
      'No diagram type detected matching given configuration for text: foo'
    );
    expect(lf.shortMessage).not.toMatch(/[\r\n]/);

    const crlf = new MermaidError('INTERNAL', 'First line\r\nSecond line\r\nThird line');
    expect(crlf.shortMessage).toBe('First line');
    expect(crlf.shortMessage).not.toMatch(/[\r\n]/);

    const cr = new MermaidError('INTERNAL', 'Legacy CR line\rSecond line');
    expect(cr.shortMessage).toBe('Legacy CR line');
    expect(cr.shortMessage).not.toMatch(/[\r\n]/);

    for (const separator of ['\u2028', '\u2029']) {
      const quoted = new MermaidError(
        'UNSUPPORTED_DIAGRAM',
        `No diagram type detected for text: foo${separator}bar\nTo use a plugin, call registerPlugins().`
      );
      expect(quoted.shortMessage).toBe('No diagram type detected for text: foo');
    }

    const single = new MermaidError('LIMIT', 'Diagram text is over the limit.', {
      cause: new LimitError('maxSourceLength', 50_000, 60_000, 'Diagram text is over the limit.'),
    });
    expect(single.limit).toBe('maxSourceLength');
    expect(single.shortMessage).toBe('Diagram text is over the limit.');
    expect(single.message).toBe('Diagram text is over the limit.');

    const empty = new MermaidError('INTERNAL', '');
    expect(empty.shortMessage).toBe('');
  });

  it('exposes single-line shortMessage on NotLoadedError and UnsupportedFormatError', () => {
    const notLoaded = new NotLoadedError([{ kind: 'diagram', name: 'flowchart' }]);
    expect(notLoaded.diagnostics).toEqual([]);
    expect(notLoaded.shortMessage).toBe(notLoaded.message);
    expect(notLoaded.shortMessage).not.toMatch(/[\r\n]/);

    const unsupported = new UnsupportedFormatError('pie', 'ascii');
    expect(unsupported.diagnostics).toEqual([]);
    expect(unsupported.shortMessage).toBe(unsupported.message);
    expect(unsupported.shortMessage).not.toMatch(/[\r\n]/);
  });
});
