/**
 * The Monarch tokenizer (#36), the TextMate grammar (#176) and the Lezer tokenizer read a
 * leading front matter block as front matter: YAML in it never leaves a flowchart mode open
 * into the diagram, so the diagram's highlighting is the same with or without it.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { preprocess } from '@mermaid-js/core/preprocess';
import { detectFlowchart } from '@mermaid-js/diagram-flowchart/testing';
import { generate, generatedDir } from './generate.ts';
import { lezerCategorise, monarchCategorise, textMateCategorise } from './highlight-testing.ts';
import type { Categorise } from './highlight-testing.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const files = generate((p) => readFileSync(join(root, p), 'utf8'));
const out = (name: string) => files.get(`${generatedDir('flowchart')}/${name}`) ?? '';
const HIGHLIGHTERS: [string, Categorise][] = [
  ['Monarch', monarchCategorise(out('flowchart.monarch.json'))],
  [
    'TextMate',
    await textMateCategorise(out('flowchart.tmLanguage.json'), 'source.mermaid-flowchart'),
  ],
  [
    'Lezer',
    await lezerCategorise(
      out('flowchart.grammar'),
      out('flowchart.tokens.js'),
      'flowchart',
      join(root, 'tools/gen-grammar/node_modules/.cache/lezer-front-matter')
    ),
  ],
];

function mmdFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return mmdFiles(join(dir, e.name));
    return e.name.endsWith('.mmd') ? [join(dir, e.name)] : [];
  });
}

/** Front matter whose YAML would open a flowchart mode (`'`, `(`, `"`, `[`, `{`). */
const FIXTURES: [string, string][] = [
  ['quote', "---\ntitle: it's (open\n---\nflowchart LR\n  A --> B\n"],
  ['string', '---\ntitle: "unclosed\nconfig:\n  theme: [dark\n---\nflowchart LR\n  A[x] --> B\n'],
  ['shape data', '---\na: A@{ shape\n---\ngraph TD\n  A --> B\n'],
  ['crlf', "---\r\ntitle: it's\r\n---\r\nflowchart LR\r\n  A --> B\r\n"],
  // The fence is on the first non-blank line, at any indent (core preprocess, #36 review).
  ['blank line first', "\n---\ntitle: it's (open\n---\nflowchart LR\n  A --> B\n"],
  ['blank lines with spaces', "  \n\n \t\n---\ntitle: it's (open\n---\nflowchart LR\n  A --> B\n"],
  ['indented fences', "  ---\n  title: it's (open\n  ---\nflowchart LR\n  A --> B\n"],
  ['indented crlf', "\r\n  ---\r\n  title: it's\r\n  ---\r\nflowchart LR\r\n  A --> B\r\n"],
  // A fence directly after the opening one is the YAML's document marker (D894).
  ['marker', "---\n---\ntitle: it's (open\n---\nflowchart LR\n  A --> B\n"],
  ['marker crlf', "---\r\n---\r\ntitle: it's\r\n---\r\nflowchart LR\r\n  A --> B\r\n"],
  ['marker indented', "  ---\n  ---\n  title: it's (open\n  ---\nflowchart LR\n  A --> B\n"],
  ['marker after a blank line', "\n---\n---\ntitle: it's (open\n---\nflowchart LR\n  A --> B\n"],
  // Blank lines between the opening fence and the document marker (D940).
  [
    'marker after blank line inside',
    "---\n\n---\ntitle: it's (open\n---\nflowchart LR\n  A --> B\n",
  ],
  [
    'marker after spaces and tabs inside',
    "---\n  \n\t\n---\ntitle: it's (open\n---\nflowchart LR\n  A --> B\n",
  ],
  [
    'marker after crlf blank line',
    "---\r\n\r\n---\r\ntitle: it's\r\n---\r\nflowchart LR\r\n  A --> B\r\n",
  ],
  [
    'marker after blank line indented',
    "  ---\n  \n  ---\n  title: it's (open\n  ---\nflowchart LR\n  A --> B\n",
  ],
  // Non-ASCII space is not a YAML blank (#8986, D940), so the second fence closes.
  ['nbsp before second fence', '---\n\u00A0\n---\nflowchart LR\n  A --> B\n'],
];

const blank = (src: string, end: number) => src.slice(0, end).replace(/[^\n]/g, ' ');

describe.each(HIGHLIGHTERS)('%s front matter', (_name, highlight) => {
  const corpus = mmdFiles(join(root, 'e2e/diagrams'))
    .map((f) => [f.slice(root.length), readFileSync(f, 'utf8')] as const)
    .filter(([, src]) => src.startsWith('---') && detectFlowchart(src) !== undefined);

  it('highlights the diagram after front matter as if the front matter were blank', () => {
    expect(corpus.length).toBeGreaterThan(20);
    const differ: string[] = [];
    for (const [file, src] of [...FIXTURES, ...corpus]) {
      const end = preprocess(src).bodyStart;
      expect(end, file).toBeGreaterThan(0);
      const got = highlight(src).slice(end);
      const want = highlight(blank(src, end) + src.slice(end)).slice(end);
      if (got.join() !== want.join()) differ.push(file);
    }
    expect(differ).toEqual([]);
  });

  it('marks the fences as meta and YAML keys as variables', () => {
    const src = '---\ntitle: x # note\n---\nflowchart LR\n';
    const cats = highlight(src);
    expect(cats.slice(0, 3)).toEqual(['Meta', 'Meta', 'Meta']);
    expect(cats.slice(4, 9)).toEqual(Array(5).fill('Variable'));
    expect(cats[src.indexOf('#')]).toBe('Comment');
    expect(cats.slice(20, 23)).toEqual(['Meta', 'Meta', 'Meta']);
    expect(cats[src.indexOf('flowchart')]).toBe('Keyword');
  });

  it('reads a fence directly after the opening one as a marker, not as the closing fence (D894)', () => {
    const src = '---\n---\ntitle: x\n---\nflowchart LR\n';
    const cats = highlight(src);
    expect(cats.slice(4, 7)).toEqual(['Meta', 'Meta', 'Meta']);
    expect(cats.slice(8, 13)).toEqual(Array(5).fill('Variable'));
    expect(cats.slice(17, 20)).toEqual(['Meta', 'Meta', 'Meta']);
    expect(cats[src.indexOf('flowchart')]).toBe('Keyword');
    // Only after at most blank lines: a fence after a YAML line or comment closes (D894, D940).
    const withBlank = '---\n\n---\ntitle: x\n---\nflowchart LR\n';
    const blankCats = highlight(withBlank);
    expect(blankCats.slice(5, 8)).toEqual(['Meta', 'Meta', 'Meta']);
    expect(blankCats.slice(9, 14)).toEqual(Array(5).fill('Variable'));
    expect(blankCats.slice(18, 21)).toEqual(['Meta', 'Meta', 'Meta']);
    expect(blankCats[withBlank.indexOf('flowchart')]).toBe('Keyword');
    const later = '---\na: 1\n---\nflowchart LR\n';
    expect(highlight(later)[later.indexOf('flowchart')]).toBe('Keyword');
    const commented = '---\n# note\n---\nflowchart LR\n';
    expect(highlight(commented)[commented.indexOf('flowchart')]).toBe('Keyword');
    const nbsp = '---\n\u00A0\n---\nflowchart LR\n';
    expect(highlight(nbsp)[nbsp.indexOf('flowchart')]).toBe('Keyword');
  });

  it('reads `---` only on the first line as an opening fence', () => {
    const cats = highlight('flowchart LR\n---\n');
    expect(cats.slice(13, 16)).not.toEqual(['Meta', 'Meta', 'Meta']);
  });

  it('reads one block: a `---` line after the closing fence opens nothing', () => {
    const src = '---\na: 1\n---\n---\nflowchart LR\n';
    const cats = highlight(src);
    expect(cats.slice(13, 16)).not.toEqual(['Meta', 'Meta', 'Meta']);
  });

  it('reads an unclosed block to the end of the text', () => {
    const src = "---\ntitle: it's (open\nflowchart LR\n  A --> B\n";
    const cats = highlight(src);
    expect(cats.slice(0, 3)).toEqual(['Meta', 'Meta', 'Meta']);
    expect(new Set(cats.slice(src.indexOf('flowchart')))).toEqual(new Set(['Other']));
  });
});
