// A message that quotes an invisible character gives its code point (#3097). Quoted as written,
// it shows as an empty pair of backticks, or as a name with nothing wrong in it. The cases reach
// their message in different ways: from a parser, a layout, an embedded diagram, the detection
// of the type and the config.
import { describe, expect, it } from 'vitest';
import { createMermaid, MermaidError } from './index.ts';

const m = createMermaid();

async function reject(src: string): Promise<MermaidError> {
  const error: unknown = await m.render('x', src).catch((e: unknown) => e);
  if (error instanceof MermaidError) return error;
  throw new Error(`expected a MermaidError, got ${JSON.stringify(error)}`);
}

describe('invisible characters in messages (#3097)', () => {
  it('names each one in the reported flowchart and points at it', async () => {
    const src =
      'flowchart LR\n  A --> B\u200b\n  subgraph one\n  C --> D\n  end\u200b\n  D --> E\n';
    const error = await reject(src);
    expect(error.diagnostics.map((d) => d.message)).toEqual([
      'Unexpected character `<U+200B>`.',
      'Unexpected character `<U+200B>`.',
    ]);
    expect(error.diagnostics.map((d) => src.slice(d.range.start, d.range.end))).toEqual([
      '\u200b',
      '\u200b',
    ]);
    expect(error.message).toContain(
      'Error at line 2, column 10: Unexpected character `<U+200B>`.\n' +
        '2 |   A --> B\u200b\n' +
        '  |          ^'
    );
  });

  it.each([
    ['a mindmap', 'mindmap\n  root((m))\u200d\n', 'got `<U+200D>`'],
    ['a JSON diagram', 'json\n{ "a": 1\u2060 }\n', 'got `<U+2060>`'],
    ['a gantt date', 'gantt\n  a :2024-01-01\u200b, 3d\n', 'date:2024-01-01<U+200B>'],
    [
      'a Chinese name',
      'sequenceDiagram\n  张三->>B: hi\n  deactivate 张三\u200b\n',
      '`张三<U+200B>` is not active',
    ],
    ['an embedded diagram', 'flowchart LR\n  mermaid x {\n    \u200bpie\n  }\n', '`<U+200B>pie`'],
    ['the start of the text', '\u200bflowchart LR\n', 'text: <U+200B>flowchart LR'],
  ])('names one in the error for %s', async (_where, src, quoted) => {
    expect((await reject(src)).shortMessage).toContain(quoted);
  });

  it.each([
    [
      'a theme',
      '---\nconfig:\n  theme: dark\u200b\n---\nflowchart LR\n  A\n',
      'Theme "dark<U+200B>" is not available',
    ],
    ['a gantt duration', 'gantt\n  a :2024-01-01, 3d\u200b\n', '"3d<U+200B>": neither a date'],
  ])('names one in the warning for %s', async (_where, src, quoted) => {
    const { warnings } = await m.render('x', src);
    expect(warnings.map((w) => w.message)).toEqual([expect.stringContaining(quoted)]);
  });

  it('names one in a warning and in its related note', async () => {
    const { warnings } = await m.render(
      'x',
      'gitGraph\n  commit id: "a\u200b"\n  commit id: "a\u200b"\n'
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.message).toContain('The commit id `a<U+200B>` is already used');
    expect(warnings[0]!.related!.map((r) => r.message)).toEqual(['`a<U+200B>` is first used here']);
  });

  it.each([
    ['a keycap', '1\ufe0f', '\u20e3', '1'],
    ['a zero-width space', 'x\u200b', '\u20e3', 'x<U+200B>'],
    ['a joiner before a letter', 'x\u200d', 'y', 'x<U+200D>'],
  ])('reads past the cut of a long text for %s', async (_what, end, rest, shown) => {
    const start = 'x'.repeat(198);
    const { shortMessage } = await reject(start + end + rest);
    expect(shortMessage).toMatch(new RegExp(`text: ${start}${shown.replace('+', '\\+')}$`));
  });

  it('keeps the joiner of an emoji', async () => {
    const technologist = '\u{1f469}\u200d\u{1f4bb}';
    const error = await reject(`mindmap\n  root((m))${technologist}\n`);
    expect(error.shortMessage).toContain(`got \`${technologist}\``);
  });
});
