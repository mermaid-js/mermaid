import { describe, expect, it } from 'vitest';
import {
  clampDiagnosticEof,
  clampEofRange,
  Diagnostics,
  ExpectedTable,
  FIRST_DIAGRAM_KIND,
  formatExpected,
  formatList,
  Kind,
} from './index.ts';
import { nameInvisible } from './diagnostics.ts';
import type { Diagnostic } from './index.ts';

const T = {
  Id: FIRST_DIAGRAM_KIND,
  Arrow: FIRST_DIAGRAM_KIND + 1,
  ThickArrow: FIRST_DIAGRAM_KIND + 2,
  Open: FIRST_DIAGRAM_KIND + 3,
  Semi: FIRST_DIAGRAM_KIND + 4,
  Str: FIRST_DIAGRAM_KIND + 5,
  End: FIRST_DIAGRAM_KIND + 6,
} as const;

const EXPECTED = new ExpectedTable([
  ['a node id', [T.Id, T.Str]],
  ['an arrow such as `-->`', [T.Arrow, T.ThickArrow]],
  ['`[`', [T.Open]],
  ['`;`', [T.Semi]],
  ['`end`', [T.End]],
  ['a line break', [Kind.Newline]],
  ['the end of the diagram', [Kind.EOF]],
]);

describe('Diagnostics', () => {
  it('collects ranged diagnostics with severity, code and message, in order', () => {
    const d = new Diagnostics();
    d.error('UNKNOWN_SHAPE', 'Unknown shape "blob".', { start: 4, end: 8 });
    d.warning('CALLBACK_IGNORED', 'click callbacks need the interactions plugin.', {
      start: 10,
      end: 15,
    });
    expect(d.list).toEqual([
      {
        severity: 'error',
        code: 'UNKNOWN_SHAPE',
        message: 'Unknown shape "blob".',
        range: { start: 4, end: 8 },
      },
      {
        severity: 'warning',
        code: 'CALLBACK_IGNORED',
        message: 'click callbacks need the interactions plugin.',
        range: { start: 10, end: 15 },
      },
    ]);
    expect(d.hasErrors).toBe(true);
  });

  it('points `related` at the opener of an unclosed construct', () => {
    const d = new Diagnostics();
    d.error(
      'UNCLOSED_LABEL',
      'Unclosed node label.',
      { start: 20, end: 20 },
      {
        related: [{ message: 'The label starts here.', range: { start: 3, end: 4 } }],
      }
    );
    expect(d.list[0]?.related).toEqual([
      { message: 'The label starts here.', range: { start: 3, end: 4 } },
    ]);
  });

  it('starts empty and without errors when only warnings exist', () => {
    const d = new Diagnostics();
    expect(d.list).toEqual([]);
    d.warning('W', 'w', { start: 0, end: 0 });
    expect(d.hasErrors).toBe(false);
  });
});

describe('Expected', () => {
  it('groups token kinds into human names in table order, without duplicates', () => {
    expect(EXPECTED.names([T.ThickArrow, T.Str, T.Arrow, T.Id])).toEqual([
      'a node id',
      'an arrow such as `-->`',
    ]);
  });

  it('caps the list at 5 names', () => {
    const all = Object.values(T).concat(Kind.Newline, Kind.EOF);
    expect(EXPECTED.names(all)).toHaveLength(5);
  });

  it('names a single kind for "got …" and falls back to a neutral name', () => {
    expect(EXPECTED.name(T.ThickArrow)).toBe('an arrow such as `-->`');
    expect(EXPECTED.name(999)).toBe('unexpected text');
  });

  it('builds an "expected" diagnostic that carries the grouped names', () => {
    const d = new Diagnostics();
    d.unexpected(
      'UNEXPECTED_TOKEN',
      { start: 2, end: 3 },
      EXPECTED.names([T.Arrow, Kind.Newline]),
      '`[`'
    );
    expect(d.list[0]).toEqual({
      severity: 'error',
      code: 'UNEXPECTED_TOKEN',
      message: 'Expected an arrow such as `-->` or a line break, got `[`.',
      range: { start: 2, end: 3 },
      expected: ['an arrow such as `-->`', 'a line break'],
    });
  });

  it('formats name lists as prose', () => {
    expect(formatExpected(['a'])).toBe('a');
    expect(formatExpected(['a', 'b'])).toBe('a or b');
    expect(formatExpected(['a', 'b', 'c'])).toBe('a, b or c');
  });

  it('joins a list of names with `and`', () => {
    expect(formatList([])).toBe('');
    expect(formatList(['a'])).toBe('a');
    expect(formatList(['a', 'b'])).toBe('a and b');
    expect(formatList(['`a`', '`b`', '`c`', '`d`'])).toBe('`a`, `b`, `c` and `d`');
  });
});

describe('clampEofRange and clampDiagnosticEof', () => {
  it('clamps a single trailing newline to the end of the last content line', () => {
    const src = 'flowchart TD\n  A --> B\n  B -->\n';
    expect(clampEofRange(src, { start: src.length, end: src.length })).toEqual({
      start: src.length - 1,
      end: src.length - 1,
    });
  });

  it('clamps multiple trailing line breaks (LF, CRLF, CR) and blank/whitespace lines', () => {
    const crlf = 'flowchart TD\r\n  B -->\r\n';
    expect(clampEofRange(crlf, { start: crlf.length, end: crlf.length })).toEqual({
      start: crlf.indexOf('\r\n  B -->') + '\r\n  B -->'.length,
      end: crlf.indexOf('\r\n  B -->') + '\r\n  B -->'.length,
    });

    const cr = 'flowchart TD\r  B -->\r';
    expect(clampEofRange(cr, { start: cr.length, end: cr.length })).toEqual({
      start: cr.length - 1,
      end: cr.length - 1,
    });

    const multi = 'flowchart TD\n  B -->\n\n   \n\t \r\n';
    expect(clampEofRange(multi, { start: multi.length, end: multi.length })).toEqual({
      start: 'flowchart TD\n  B -->'.length,
      end: 'flowchart TD\n  B -->'.length,
    });

    const trailingSpacesOnContent = 'flowchart TD\n  B -->  \n  \n';
    expect(
      clampEofRange(trailingSpacesOnContent, {
        start: trailingSpacesOnContent.length,
        end: trailingSpacesOnContent.length,
      })
    ).toEqual({
      start: 'flowchart TD\n  B -->  '.length,
      end: 'flowchart TD\n  B -->  '.length,
    });

    const trailingWhitespaceLineNoNl = 'flowchart TD\n  B -->\n   ';
    expect(
      clampEofRange(trailingWhitespaceLineNoNl, {
        start: trailingWhitespaceLineNoNl.length,
        end: trailingWhitespaceLineNoNl.length,
      })
    ).toEqual({
      start: 'flowchart TD\n  B -->'.length,
      end: 'flowchart TD\n  B -->'.length,
    });
  });

  it('clamps empty and whitespace-only inputs to 0..0', () => {
    for (const src of ['', '\n', '  \n', '   ', '\r\n\t \n']) {
      expect(clampEofRange(src, { start: src.length, end: src.length })).toEqual({
        start: 0,
        end: 0,
      });
    }
  });

  it('leaves inputs without a trailing line break unchanged', () => {
    for (const src of ['flowchart TD\n  B -->', 'flowchart TD\n  B -->  ', 'A']) {
      const range = { start: src.length, end: src.length };
      expect(clampEofRange(src, range)).toBe(range);
    }
  });

  it('leaves non-EOF and non-zero-width ranges unchanged', () => {
    const src = 'flowchart TD\n  B -->\n';
    const mid = { start: 5, end: 5 };
    const span = { start: src.length - 2, end: src.length };
    expect(clampEofRange(src, mid)).toBe(mid);
    expect(clampEofRange(src, span)).toBe(span);
  });

  it('clamps both primary range and related ranges on a diagnostic without mutating the input', () => {
    const src = 'flowchart TD\n  A[one\n  B --> C\n';
    const input: Diagnostic = {
      severity: 'error',
      code: 'UNCLOSED',
      message: 'Unclosed node label.',
      range: { start: 16, end: 17 },
      related: [{ message: 'The text ends here.', range: { start: src.length, end: src.length } }],
    };
    const clamped = clampDiagnosticEof(src, input);
    expect(clamped.range).toEqual({ start: 16, end: 17 });
    expect(clamped.related).toEqual([
      { message: 'The text ends here.', range: { start: src.length - 1, end: src.length - 1 } },
    ]);
    // Input is untouched.
    expect(input.related![0]!.range).toEqual({ start: src.length, end: src.length });
  });

  it('names invisible characters in the message and the related notes, and keeps the ranges', () => {
    const input: Diagnostic = {
      severity: 'warning',
      code: 'DUPLICATE_ID',
      message: '`a\u200b` is already used.',
      range: { start: 3, end: 5 },
      related: [
        { message: 'The list starts here.', range: { start: 0, end: 1 } },
        { message: '`a\u200b` is first used here.', range: { start: 0, end: 2 } },
      ],
    };
    expect(clampDiagnosticEof('a\u200b a\u200b', input)).toEqual({
      ...input,
      message: '`a<U+200B>` is already used.',
      related: [
        input.related![0],
        { message: '`a<U+200B>` is first used here.', range: { start: 0, end: 2 } },
      ],
    });
    const plain = { ...input, message: '`a` is already used.', related: [input.related![0]!] };
    expect(clampDiagnosticEof('a  a', plain)).toBe(plain);
  });
});

describe('nameInvisible (#3097)', () => {
  it.each([
    ['a zero-width space', '`\u200b`', '`<U+200B>`'],
    ['a joiner and a non-joiner', '`\u200d\u200c`', '`<U+200D><U+200C>`'],
    ['a byte order mark', '`\ufeff`', '`<U+FEFF>`'],
    ['one inside a word', '`en\u200bd`', '`en<U+200B>d`'],
    ['a joiner beside a zero-width space', '`é\u200b\u200d`', '`é<U+200B><U+200D>`'],
    ['one after a Chinese word', '`张三\u200b`', '`张三<U+200B>`'],
    ['a soft hyphen after an accent', '`é\u00ad`', '`é<U+00AD>`'],
    ['one above U+FFFF', '`\u{e0041}`', '`<U+E0041>`'],
  ])('names %s', (_what, text, named) => {
    expect(nameInvisible(text)).toBe(named);
    // A message can pass twice: in its diagnostic, then in the error made of it.
    expect(nameInvisible(named)).toBe(named);
  });

  it.each([
    ['an emoji sequence', '`\u{1f469}\u200d\u{1f4bb}`'],
    ['an emoji variation selector', '`\u2699\ufe0f`'],
    ['a keycap', '`1\ufe0f\u20e3`'],
    ['a Persian word', '`\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645`'],
    ['a Devanagari cluster', '`\u0915\u094d\u200d\u0937`'],
    ['blanks', '`a b`, `\u00a0`, `\t\n`'],
  ])('keeps %s as written', (_what, text) => {
    expect(nameInvisible(text)).toBe(text);
  });
});
