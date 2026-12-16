import { describe, expect, it } from 'vitest';
import { createMermaid, MermaidError } from './index.ts';

async function reject(fn: () => Promise<unknown>): Promise<MermaidError> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof MermaidError) return e;
    throw e;
  }
  throw new Error('expected rejection');
}

describe('EOF diagnostic range clamping (D945)', () => {
  const m = createMermaid();

  it('points a trailing-newline EOF syntax error at the end of the last content line', async () => {
    const src = 'flowchart TD\n  A --> B\n  B -->\n';
    const err = await reject(() => m.parse(src));
    expect(err.code).toBe('SYNTAX');
    expect(err.line).toBe(3);
    expect(err.column).toBe(8);
    expect(err.offset).toBe(src.length - 1);
    expect(err.length).toBe(0);
    expect(err.diagnostics[0]!.range).toEqual({ start: src.length - 1, end: src.length - 1 });
    expect(err.message).toContain('Error at line 3, column 8:');
    expect(err.message).toContain('3 |   B -->\n  |        ^');
    expect(err.message).not.toContain('line 4');
  });

  it('clamps multiple trailing blank/whitespace lines and CRLF endings to the last content line', async () => {
    const multi = 'flowchart TD\n  A --> B\n  B -->\n\n   \n  \n';
    const e1 = await reject(() => m.parse(multi));
    expect(e1.line).toBe(3);
    expect(e1.column).toBe(8);
    expect(e1.offset).toBe('flowchart TD\n  A --> B\n  B -->'.length);

    const crlf = 'flowchart TD\r\n  A --> B\r\n  B -->\r\n';
    const e2 = await reject(() => m.parse(crlf));
    expect(e2.line).toBe(3);
    expect(e2.column).toBe(8);
    expect(e2.offset).toBe('flowchart TD\r\n  A --> B\r\n  B -->'.length);
  });

  it('keeps an EOF error without a trailing newline unchanged on the last content line', async () => {
    const src = 'flowchart TD\n  A --> B\n  B -->';
    const err = await reject(() => m.parse(src));
    expect(err.line).toBe(3);
    expect(err.column).toBe(8);
    expect(err.offset).toBe(src.length);
  });

  it('clamps "The text ends here." related notes on unclosed labels, blocks and front matter', async () => {
    const label = 'flowchart TD\n  A[one\n  B --> C\n';
    const eLabel = await reject(() => m.parse(label));
    expect(eLabel.diagnostics[0]!.related).toEqual([
      {
        message: 'The text ends here.',
        range: { start: label.length - 1, end: label.length - 1 },
      },
    ]);
    expect(eLabel.message).toContain('Note at line 3, column 10: The text ends here.');
    expect(eLabel.message).toContain('3 |   B --> C\n  |          ^');

    const block = 'flowchart TD\n  subgraph S\n    A --> B\n\n';
    const eBlock = await reject(() => m.parse(block));
    expect(eBlock.diagnostics[0]!.related).toEqual([
      {
        message: 'The text ends here.',
        range: {
          start: 'flowchart TD\n  subgraph S\n    A --> B'.length,
          end: 'flowchart TD\n  subgraph S\n    A --> B'.length,
        },
      },
    ]);
    expect(eBlock.message).toContain('Note at line 3, column 12: The text ends here.');

    const fm = '---\ntitle: Test\n';
    const eFm = await reject(() => m.parse(fm));
    expect(eFm.diagnostics[0]!.code).toBe('UNCLOSED_FRONT_MATTER');
    expect(eFm.line).toBe(2);
    expect(eFm.column).toBe(12);
    expect(eFm.offset).toBe(fm.length - 1);
  });

  it('clamps empty and whitespace-only inputs to line 1, column 1', async () => {
    for (const src of ['', '\n', '  \n', '\r\n  \r\n']) {
      const err = await reject(() => m.parse(src));
      expect(err.offset).toBe(0);
      expect(err.line).toBe(1);
      expect(err.column).toBe(1);
    }
  });

  it('clamps EOF errors inside embedded mermaid blocks to the block last content line', async () => {
    const src = [
      'flowchart TD',
      '  mermaid sub {',
      '    flowchart LR',
      '      A -->',
      '  }',
      '',
    ].join('\n');
    const err = await reject(() => m.parse(src));
    // Line 4 is `      A -->`, line 5 is `  }`. Error must point at line 4, column 12, not line 5.
    expect(err.line).toBe(4);
    expect(err.column).toBe(12);
    expect(err.message).toContain('4 |       A -->\n  |            ^');
  });
});
