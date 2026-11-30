// #836, D610: a v12 Markdown label (mindmap, state, requirement, class) that holds a code span
// still reads the bold and italic outside the span, and draws the span, with the stars inside it,
// as written. Each type's `baseline/text/emphasis-beside-code-span.mmd` holds the cases.
// Requirement's fixture sets `markdownAlwaysOn` (#1368): every label is markdown, so its spans
// are inline code.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assertInert } from '@mermaid-js/core/svg';
import { createMermaid } from './index.ts';

const fixture = (dir: string): string =>
  readFileSync(
    new URL(
      `../../../e2e/diagrams/${dir}/baseline/text/emphasis-beside-code-span.mmd`,
      import.meta.url
    ),
    'utf8'
  );

/** Each `<tspan>`'s text with whether it is bold or italic, in document order. */
const spans = (svg: string): string[] =>
  [...svg.matchAll(/<tspan([^>]*)>([^<]*)<\/tspan>/g)].map(([, attrs, text]) => {
    const bold = attrs!.includes('font-weight="bold"') ? 'b:' : '';
    const italic = attrs!.includes('font-style="italic"') ? 'i:' : '';
    return `${bold}${italic}${text!}`;
  });

// The mindmap fixture sets `markdownAlwaysOn`, so every label is markdown (#1368): the emphasis
// outside a span is read and the span is inline code, the stars inside it as written.
describe('emphasis beside a code span in mindmap, with markdownAlwaysOn (#836, #1368)', () => {
  it('reads the emphasis outside the span and draws the span as inline code', async () => {
    const { svg, warnings } = await createMermaid().render('d', fixture('mindmap'));
    expect(warnings).toEqual([]);
    assertInert(svg);
    const drawn = spans(svg);
    expect(drawn).toContain('b:bold');
    expect(drawn).toContain('i:italic');
    const code = [...svg.matchAll(/<tspan[^>]*font-family="[^"]*mono[^"]*"[^>]*>([^<]*)</gi)];
    expect(code.map((m) => m[1])).toEqual(['code', '**not bold**', 'x_1', 'y']);
    expect(svg).not.toContain('`');
    expect(svg).not.toMatch(/&amp;#(42|95);|&#(42|95);/);
  });
});

describe.each([{ type: 'state', dir: 'state-diagram-v2' }])(
  'emphasis beside a code span in $type (#836, D610)',
  ({ dir }) => {
    it('reads the emphasis outside the span and draws the span as written', async () => {
      const { svg, warnings } = await createMermaid().render('d', fixture(dir));
      expect(warnings).toEqual([]);
      assertInert(svg);
      const drawn = spans(svg);
      expect(drawn).toContain('b:bold');
      expect(drawn.some((s) => s.includes(' and `code`'))).toBe(true);
      // A requirement's name is bold as a whole.
      expect(drawn.some((s) => s.endsWith('i:italic'))).toBe(true);
      expect(drawn.some((s) => s.includes('`**not bold**`'))).toBe(true);
      expect(drawn.some((s) => s.includes('`x_1`'))).toBe(true);
      // The character references the label reader adds are drawn as the characters.
      expect(svg).not.toMatch(/&amp;#(42|95);|&#(42|95);/);
      expect(svg).not.toContain('**bold**');
    });
  }
);

describe('emphasis beside a code span in requirement, with markdownAlwaysOn (#1368)', () => {
  it('reads the emphasis outside the span and draws the span as inline code', async () => {
    const { svg, warnings } = await createMermaid().render('d', fixture('requirement'));
    expect(warnings).toEqual([]);
    assertInert(svg);
    const drawn = spans(svg);
    expect(drawn).toContain('b:bold');
    expect(drawn.some((s) => s.endsWith('i:italic'))).toBe(true);
    // The spans are code: their text without the backticks, the stars inside kept.
    for (const code of ['code', '**not bold**', 'x_1', 'sim'])
      expect(drawn.some((s) => s.replace(/^(b:|i:)+/, '') === code)).toBe(true);
    expect(drawn.join('')).not.toContain('`');
    expect(svg).not.toMatch(/&amp;#(42|95);|&#(42|95);/);
  });
});

// Class's fixture sets `markdownAlwaysOn` (#1368, #1389): every label is markdown, so the emphasis
// outside the span is read and the span is drawn as inline code, the stars inside it as written.
describe('emphasis beside a code span in class, with markdownAlwaysOn (#836, #1389)', () => {
  it('reads the emphasis outside the span and draws the span as code', async () => {
    const { svg, warnings } = await createMermaid().render('d', fixture('class-diagram'));
    expect(warnings).toEqual([]);
    assertInert(svg);
    const drawn = spans(svg);
    expect(drawn).toContain('b:bold and ');
    expect(drawn.some((s) => s.endsWith('i:italic'))).toBe(true);
    const code = [...svg.matchAll(/<tspan[^>]*font-family="monospace"[^>]*>([^<]*)<\/tspan>/g)];
    expect(code.map((m) => m[1])).toEqual(expect.arrayContaining(['code', '**not bold**', 'x_1']));
    expect(svg).not.toMatch(/&amp;#(42|95);|&#(42|95);/);
    expect(svg).not.toContain('**bold**');
  });
});
