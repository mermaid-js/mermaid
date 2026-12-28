/**
 * Preprocess through its stage API (the public `mermaid` API does not exist yet). Cases
 * ported from v12's `diagram-api/frontmatter.spec.ts` keep v12's expected values; `body` is
 * what v12 returned as `text` (v13 does not consume blank lines after the closing fence, which
 * only changes nothing for the diagram but keeps line numbers exact).
 */
import { describe, expect, it } from 'vitest';
import { LineIndex } from '../parser-kit/index.ts';
import { preprocess } from './index.ts';

const body = (src: string) => src.slice(preprocess(src).bodyStart);
const meta = (src: string) => {
  const fm = preprocess(src).frontMatter;
  return { title: fm?.title, config: fm?.config };
};
const at = (src: string, offset: number) => new LineIndex(src).position(offset);

describe('preprocess: front matter', () => {
  it('reads title and config and starts the body after the closing fence', () => {
    const src = '---\ntitle: Hello\nconfig:\n  theme: classic-dark\n---\nflowchart TD\n  A-->B\n';
    const r = preprocess(src);
    expect(src.slice(r.bodyStart)).toBe('flowchart TD\n  A-->B\n');
    expect(r.frontMatter?.title).toBe('Hello');
    expect(r.frontMatter?.config).toEqual({ theme: 'classic-dark' });
    expect(r.frontMatter?.range).toEqual({ start: 0, end: src.indexOf('flowchart') });
    expect(src.slice(r.frontMatter?.yamlRange.start, r.frontMatter?.yamlRange.end)).toBe(
      'title: Hello\nconfig:\n  theme: classic-dark'
    );
    expect(r.diagnostics).toEqual([]);
  });

  it('leaves a source without front matter alone', () => {
    expect(preprocess('diagram')).toEqual({ bodyStart: 0, directives: [], diagnostics: [] });
  });

  it('does not read front matter that is not at the start', () => {
    const src = 'diagram\n---\ntitle: foo\n---\n';
    expect(preprocess(src)).toEqual({ bodyStart: 0, directives: [], diagnostics: [] });
  });

  it.each([
    ['empty', '---\n\n---\ndiagram'],
    ['a number', '---\n1\n---\ndiagram'],
    ['null', '---\nnull\n---\ndiagram'],
  ])('ignores %s front matter (v12)', (_name, src) => {
    expect(body(src)).toBe('diagram');
    expect(meta(src)).toEqual({});
  });

  it('warns about a front matter that is not a mapping, and ignores it (v12 ignores it silently)', () => {
    const r = preprocess('---\n- 1\n- 2\n---\ndiagram');
    expect(r.frontMatter?.data).toBeNull();
    expect(r.diagnostics.map((d) => [d.severity, d.code])).toEqual([
      ['warning', 'FRONT_MATTER_NOT_A_MAPPING'],
    ]);
  });

  it('closes at the first fence line; `---` inside a value does not close', () => {
    expect(meta('---\ntitle: foo---bar\n---\ndiagram\n---\ntest')).toEqual({ title: 'foo---bar' });
    expect(body('---\ntitle: foo---bar\n---\ndiagram\n---\ntest')).toBe('diagram\n---\ntest');
    const src = '---\ntitle: |\n   multi-line string\n   ---\n---\ndiagram';
    expect(meta(src)).toEqual({ title: 'multi-line string\n---\n' });
    expect(body(src)).toBe('diagram');
  });

  it('keeps title as v12 does: truthy values only, as strings', () => {
    expect(meta('---\ntitle: true\n---\ndiagram').title).toBe('true');
    expect(meta('---\ntitle: 42\n---\ndiagram').title).toBe('42');
    expect(meta('---\ntitle: 0\n---\ndiagram').title).toBeUndefined();
  });

  it('returns only title and config, and the whole document as data', () => {
    const r = preprocess('---\ninvalid: true\ntitle: foo\ntest: bar\n---\ndiagram');
    expect(meta('---\ninvalid: true\ntitle: foo\ntest: bar\n---\ndiagram')).toEqual({
      title: 'foo',
    });
    expect(r.frontMatter?.data).toEqual({ invalid: true, title: 'foo', test: 'bar' });
  });

  it('reads keep-chomped block scalars at the end of front matter without an extra newline (#9560)', () => {
    const src = '---\ntitle: |+\n  Hello\n\n---\nflowchart TD\n  A --> B\n';
    const r = preprocess(src);
    expect(r.diagnostics).toEqual([]);
    expect(r.frontMatter?.title).toBe('Hello\n');
  });

  it('reads config values with their JSON-schema types', () => {
    const src =
      '---\ntitle: hello\nconfig:\n  graph:\n    string: hello\n    number: 14\n    boolean: false\n    array: [1, 2, 3]\n---\ndiagram';
    expect(meta(src)).toEqual({
      title: 'hello',
      config: { graph: { string: 'hello', number: 14, boolean: false, array: [1, 2, 3] } },
    });
  });

  it('moves the legacy displayMode to gantt.displayMode (v12)', () => {
    expect(meta('---\ndisplayMode: compact\n---\ngantt').config).toEqual({
      gantt: { displayMode: 'compact' },
    });
    expect(
      meta('---\ndisplayMode: compact\nconfig:\n  gantt:\n    barGap: 4\n---\ngantt').config
    ).toEqual({
      gantt: { barGap: 4, displayMode: 'compact' },
    });
  });

  it('warns and ignores a config that is not a mapping', () => {
    const r = preprocess('---\nconfig: dark\n---\ndiagram');
    expect(r.frontMatter?.config).toBeUndefined();
    expect(r.diagnostics.map((d) => d.code)).toEqual(['FRONT_MATTER_CONFIG']);
  });

  it('reads a key indented with a non-breaking space as a top-level key, as v12 does (#8986)', () => {
    const src = '---\nconfig:\n\u00a0 theme: forest\n---\nflowchart TD\n a-->b\n';
    const r = preprocess(src);
    expect(r.diagnostics).toEqual([]);
    expect(r.frontMatter?.config).toBeUndefined();
    expect(r.frontMatter?.data).toEqual({ config: null, '\u00a0 theme': 'forest' });
    expect(src.slice(r.bodyStart)).toBe('flowchart TD\n a-->b\n');

    const rb = preprocess(`\uFEFF${src}`);
    expect(rb.diagnostics).toEqual([]);
    expect(rb.frontMatter?.data).toEqual({ config: null, '\u00a0 theme': 'forest' });
  });

  it.each([
    ['spaces', '   ---\n   title: foo\n   ---\n   diagram', '   diagram'],
    ['a tab', '\t---\n\ttitle: foo\n\t---\n\tdiagram', '\tdiagram'],
  ])('reads a fence indented with %s, closed at the same indent (#7613)', (_name, src, rest) => {
    expect(meta(src)).toEqual({ title: 'foo' });
    expect(body(src)).toBe(rest);
  });

  it('dedents indented front matter with nested config (#7613)', () => {
    const src =
      '   ---\n   config:\n     sankey:\n       showValues: true\n   ---\n   sankey\n   a,b,8';
    expect(meta(src).config).toEqual({ sankey: { showValues: true } });
    expect(body(src)).toBe('   sankey\n   a,b,8');
  });

  it('does not close on a fence with a different indent', () => {
    const r = preprocess('---\ntitle: foo\n   ---\n   diagram');
    expect(r.frontMatter).toBeUndefined();
    expect(r.diagnostics.map((d) => d.code)).toEqual(['UNCLOSED_FRONT_MATTER']);
  });

  it.each([
    ['CRLF', '---\r\ntitle: CRLF\r\n---\r\ngraph TD\r\n'],
    ['CR', '---\rtitle: CRLF\r---\rgraph TD\r'],
  ])('handles %s line breaks without normalising the text', (_name, src) => {
    const r = preprocess(src);
    expect(r.frontMatter?.title).toBe('CRLF');
    expect(src.slice(r.bodyStart)).toMatch(/^graph TD\r/);
  });

  it('allows trailing blanks on the fences and keeps blank lines after the closing fence', () => {
    const src = '---   \ntitle: t\n---  \t\n\n\ngraph TD\n';
    expect(meta(src).title).toBe('t');
    expect(body(src)).toBe('\n\ngraph TD\n');
  });

  it('skips a byte order mark before the opening fence (D642)', () => {
    const src = '\uFEFF---\ntitle: Hello\nconfig:\n  theme: classic-dark\n---\npie\n  "a" : 1\n';
    const r = preprocess(src);
    expect(meta(src)).toEqual({ title: 'Hello', config: { theme: 'classic-dark' } });
    expect(src.slice(r.bodyStart)).toBe('pie\n  "a" : 1\n');
    expect(r.frontMatter?.range).toEqual({ start: 1, end: src.indexOf('pie') });
    expect(r.diagnostics).toEqual([]);
  });

  it('skips only one byte order mark, and only at the start', () => {
    expect(preprocess('\uFEFF\uFEFF---\ntitle: a\n---\npie\n').frontMatter).toBeUndefined();
    expect(preprocess('\uFEFF\n---\ntitle: a\n---\npie\n').frontMatter?.title).toBe('a');
    expect(preprocess('\uFEFFpie\n  "a" : 1\n')).toEqual({
      bodyStart: 0,
      directives: [],
      diagnostics: [],
    });
  });

  it('does not take `----` or text after the dashes as a fence', () => {
    expect(preprocess('----\nfour dashes\n----\n').frontMatter).toBeUndefined();
    expect(preprocess('--- x\ntitle: a\n---\n').frontMatter).toBeUndefined();
  });
});

describe('preprocess: front matter after leading `%%` lines (D704, D705)', () => {
  const fmStart = (src: string) => src.indexOf('---');
  const after = (src: string) => src.indexOf('pie');

  it('reads the front matter after a `%%` comment line', () => {
    const src = '%% a comment\n---\ntitle: T\nconfig:\n  theme: forest\n---\npie\n  "a" : 1\n';
    const r = preprocess(src);
    expect(meta(src)).toEqual({ title: 'T', config: { theme: 'forest' } });
    expect(r.bodyStart).toBe(after(src));
    expect(r.frontMatter?.range).toEqual({ start: fmStart(src), end: after(src) });
    expect(r.directives).toEqual([]);
    expect(r.diagnostics).toEqual([]);
  });

  it('reads a directive above the fence, at its offset in the source (#1204)', () => {
    const src = '%%{init: {"theme": "forest"}}%%\n---\ntitle: Commented\n---\npie\n  "A" : 40\n';
    const r = preprocess(src);
    expect(r.frontMatter?.title).toBe('Commented');
    expect(r.frontMatter?.range).toEqual({ start: fmStart(src), end: after(src) });
    expect(r.bodyStart).toBe(after(src));
    expect(r.directives.map((d) => [d.kind, d.range, d.args])).toEqual([
      ['init', { start: 0, end: 31 }, { theme: 'forest' }],
    ]);
    expect(r.diagnostics).toEqual([]);
  });

  it.each([
    ['several comment lines', '%% one\n  %% two\n%%\n---\ntitle: T\n---\npie\n'],
    ['blank lines between', '\n%% one\n\n  \n%%{wrap}%%\n\n---\ntitle: T\n---\npie\n'],
    ['CRLF', '%% one\r\n%%{wrap}%%\r\n---\r\ntitle: T\r\n---\r\npie\r\n'],
    ['a BOM then a comment', '﻿%% one\n---\ntitle: T\n---\npie\n'],
    ['an indented fence', '%% one\n  ---\n  title: T\n  ---\npie\n'],
  ])('reads the front matter after %s', (_name, src) => {
    const r = preprocess(src);
    expect(r.frontMatter?.title).toBe('T');
    expect(r.frontMatter?.range.start).toBe(src.lastIndexOf('\n', fmStart(src)) + 1);
    expect(r.bodyStart).toBe(after(src));
    expect(r.diagnostics).toEqual([]);
  });

  it('keeps directives above and below the front matter in source order', () => {
    const src = '%% c\n%%{init: {"a": 1}}%%\n---\ntitle: T\n---\n%%{wrap}%%\npie\n';
    const r = preprocess(src);
    expect(r.directives.map((d) => [d.name, src.slice(d.range.start, d.range.end)])).toEqual([
      ['init', '%%{init: {"a": 1}}%%'],
      ['wrap', '%%{wrap}%%'],
    ]);
  });

  it('does not read a `%%{` inside a comment line above the fence as a directive', () => {
    const src =
      '%% use %%{init: {"theme":"classic-dark"} to theme\n%% or %%{wrap}%% here\n---\ntitle: T\n---\n%%{wrap}%%\npie\n';
    const r = preprocess(src);
    expect(r.frontMatter?.title).toBe('T');
    expect(r.diagnostics).toEqual([]);
    expect(r.directives.map((d) => d.range.start)).toEqual([src.lastIndexOf('%%{wrap}%%')]);
  });

  it('reads indented whole directive lines above the fence, between comment lines', () => {
    const src = '%% c %%{\n  %%{init: {"a": 1}}%%\n%% }%%\n---\ntitle: T\n---\npie\n';
    const r = preprocess(src);
    expect(r.diagnostics).toEqual([]);
    expect(r.directives.map((d) => [d.name, src.slice(d.range.start, d.range.end)])).toEqual([
      ['init', '%%{init: {"a": 1}}%%'],
    ]);
  });

  it('does not read a `%%{` inside the YAML as a directive', () => {
    const src = '%% c\n---\ntitle: "%%{init: {}}%%"\n---\npie\n';
    const r = preprocess(src);
    expect(r.frontMatter?.title).toBe('%%{init: {}}%%');
    expect(r.directives).toEqual([]);
  });

  it.each([
    ['text before the fence', 'pie\n---\ntitle: T\n---\n'],
    ['a directive line with text after it', '%%{wrap}%% pie\n---\ntitle: T\n---\n'],
    ['a directive that is not closed on its line', '%%{init: {\n}}%%\n---\ntitle: T\n---\npie\n'],
    ['only a comment', '%% c\n'],
  ])('finds no front matter after %s, as before', (_name, src) => {
    const r = preprocess(src);
    expect(r.frontMatter).toBeUndefined();
    expect(r.bodyStart).toBe(0);
  });

  it('reports an unclosed fence after a comment line', () => {
    const src = '%% c\n---\ntitle: x\npie\n';
    const r = preprocess(src);
    expect(r.bodyStart).toBe(src.length);
    expect(r.diagnostics.map((d) => [d.code, d.related?.[0]?.range])).toEqual([
      ['UNCLOSED_FRONT_MATTER', { start: 5, end: 8 }],
    ]);
  });
});

describe('preprocess: an indented opening fence closed at column 0 (D864)', () => {
  it('skips the block without reading it and warns', () => {
    const src = '      ---\ntitle: "Grades"\n---\nradar-beta\n  axis a, b\n';
    const r = preprocess(src);
    expect(r.frontMatter).toBeUndefined();
    expect(src.slice(r.bodyStart)).toBe('radar-beta\n  axis a, b\n');
    expect(r.diagnostics).toEqual([
      {
        severity: 'warning',
        code: 'FRONT_MATTER_IGNORED',
        message:
          'The front matter was not read: its closing `---` needs the indent of the opening one.',
        range: { start: 6, end: 9 },
      },
    ]);
  });

  it.each([
    ['invalid YAML', '  ---\ntitle: [\n---\npie\n'],
    ['comment lines', '  ---\n  %% c\ntitle: x\n  %% c\n---\npie\n'],
    ['a directive', '  ---\n%%{init: {"theme": "forest"}}%%\n---\npie\n'],
  ])('does not read %s inside the skipped block', (_name, src) => {
    const r = preprocess(src);
    expect(src.slice(r.bodyStart)).toBe('pie\n');
    expect(r.directives).toEqual([]);
    expect(r.diagnostics.map((d) => d.code)).toEqual(['FRONT_MATTER_IGNORED']);
  });

  it('skips it with CRLF line breaks, trailing blanks on the fences and no final newline', () => {
    const src = '\t--- \r\ntitle: x\r\n---  \r\npie';
    const r = preprocess(src);
    expect(src.slice(r.bodyStart)).toBe('pie');
    expect(r.diagnostics.map((d) => d.code)).toEqual(['FRONT_MATTER_IGNORED']);
  });

  it('skips it after leading `%%` lines, whose directives still apply (D704, D705)', () => {
    const src = '%%{init: {"theme": "forest"}}%%\n  ---\ntitle: x\n---\npie\n';
    const r = preprocess(src);
    expect(src.slice(r.bodyStart)).toBe('pie\n');
    expect(r.directives).toHaveLength(1);
    expect(r.diagnostics.map((d) => d.code)).toEqual(['FRONT_MATTER_IGNORED']);
  });

  it('closes at the first column-0 fence', () => {
    const src = '  ---\na: 1\n---\npie\n---\n';
    expect(body(src)).toBe('pie\n---\n');
  });

  it('still reads the front matter when a fence with the same indent comes later', () => {
    const src = '  ---\n  title: x\n---\n  y: 1\n  ---\npie\n';
    const r = preprocess(src);
    // As v12: the same-indent fence closes it, and the `---` between them is YAML's to judge.
    expect(src.slice(r.bodyStart)).toBe('pie\n');
    expect(r.diagnostics.map((d) => d.code)).not.toContain('FRONT_MATTER_IGNORED');
  });

  it.each([
    ['a smaller indent that is not column 0', '    ---\ntitle: x\n  ---\npie\n'],
    ['a larger indent', '  ---\ntitle: x\n    ---\npie\n'],
    ['an indent, under a column-0 opener', '---\ntitle: x\n  ---\npie\n'],
    ['column 0 with text after it', '  ---\ntitle: x\n--- x\npie\n'],
  ])('stays unclosed when the only other fence has %s', (_name, src) => {
    const r = preprocess(src);
    expect(r.bodyStart).toBe(src.length);
    expect(r.diagnostics.map((d) => d.code)).toEqual(['UNCLOSED_FRONT_MATTER']);
  });
});

describe('preprocess: a `---` after the opening fence (at most blank lines between), with a later fence (D894, D940)', () => {
  const repro = '---\n---\nconfig:\n  theme: forest\n---\nflowchart LR\n  A --> B\n';

  it('reads the block to the later fence, as v12 does (mermaid-js/mermaid-v13#1686)', () => {
    const r = preprocess(repro);
    expect(repro.slice(r.bodyStart)).toBe('flowchart LR\n  A --> B\n');
    expect(r.frontMatter?.config).toEqual({ theme: 'forest' });
    expect(r.frontMatter?.range).toEqual({ start: 0, end: repro.indexOf('flowchart') });
    // The second `---` is in the YAML, as its document-start marker.
    expect(repro.slice(r.frontMatter?.yamlRange.start, r.frontMatter?.yamlRange.end)).toBe(
      '---\nconfig:\n  theme: forest'
    );
    expect(r.diagnostics).toEqual([]);
  });

  it('reads nested config, a title and a layout name after the marker', () => {
    const src =
      '---\n---\ntitle: Plan\nconfig:\n  layout: tidy-tree\n  mindmap:\n    padding: 12\n---\nmindmap\n  root\n';
    expect(meta(src)).toEqual({
      title: 'Plan',
      config: { layout: 'tidy-tree', mindmap: { padding: 12 } },
    });
    expect(body(src)).toBe('mindmap\n  root\n');
  });

  it.each([
    ['CRLF line breaks', repro.replaceAll('\n', '\r\n'), 'flowchart LR\r\n  A --> B\r\n'],
    [
      'trailing blanks on the fences',
      '---  \n--- \t\nconfig:\n  theme: forest\n---  \nflowchart LR\n',
      'flowchart LR\n',
    ],
    [
      'indented fences',
      '  ---\n  ---\n  config:\n    theme: forest\n  ---\n  flowchart LR\n',
      '  flowchart LR\n',
    ],
    ['leading `%%` lines (D704)', `%% a comment\n${repro}`, 'flowchart LR\n  A --> B\n'],
  ])('reads it with %s', (_name, src, rest) => {
    const r = preprocess(src);
    expect(r.frontMatter?.config).toEqual({ theme: 'forest' });
    expect(src.slice(r.bodyStart)).toBe(rest);
    expect(r.diagnostics).toEqual([]);
  });

  it('closes at the first fence after the marker, not the last', () => {
    const src = '---\n---\ntitle: a\n---\ndiagram\n---\nmore';
    expect(meta(src)).toEqual({ title: 'a' });
    expect(body(src)).toBe('diagram\n---\nmore');
  });

  it('reads three fences in a row as an empty document', () => {
    const r = preprocess('---\n---\n---\ndiagram');
    expect(r.frontMatter?.data).toBeNull();
    expect('---\n---\n---\ndiagram'.slice(r.bodyStart)).toBe('diagram');
    expect(r.diagnostics).toEqual([]);
  });

  it('takes diagram text between the marker and a later fence as YAML, as v12 does', () => {
    const src = '---\n---\nflowchart LR\n  A --> B\n---\n';
    const r = preprocess(src);
    expect(r.bodyStart).toBe(src.length);
    expect(r.frontMatter?.data).toBeNull();
    expect(r.diagnostics.map((d) => d.code)).toEqual(['FRONT_MATTER_NOT_A_MAPPING']);
  });

  it('stays an empty block when no fence follows (v12 rejects the text)', () => {
    const src = '---\n---\nflowchart LR\n  A --> B\n';
    const r = preprocess(src);
    expect(src.slice(r.bodyStart)).toBe('flowchart LR\n  A --> B\n');
    expect(r.frontMatter?.data).toBeNull();
    expect(r.frontMatter?.yamlRange).toEqual({ start: 4, end: 4 });
    expect(r.diagnostics).toEqual([]);
  });

  it('stays an empty block when the later fence has another indent', () => {
    const src = '---\n---\ndiagram\n  ---\n';
    expect(body(src)).toBe('diagram\n  ---\n');
    const indented = '  ---\n  ---\ndiagram\n---\n';
    expect(body(indented)).toBe('diagram\n---\n');
    expect(preprocess(indented).diagnostics).toEqual([]);
  });

  it('reads to the next fence when only blank lines precede the marker (#9231)', () => {
    const src = '---\n\n---\nconfig:\n  theme: forest\n---\nflowchart LR\n  A --> B\n';
    const r = preprocess(src);
    expect(src.slice(r.bodyStart)).toBe('flowchart LR\n  A --> B\n');
    expect(r.frontMatter?.config).toEqual({ theme: 'forest' });
    expect(r.frontMatter?.range).toEqual({ start: 0, end: src.indexOf('flowchart') });
    expect(src.slice(r.frontMatter?.yamlRange.start, r.frontMatter?.yamlRange.end)).toBe(
      '\n---\nconfig:\n  theme: forest'
    );
    expect(r.diagnostics).toEqual([]);
  });

  it.each([
    [
      'a line of spaces',
      '---\n  \n---\nconfig:\n  theme: forest\n---\nflowchart LR\n',
      'flowchart LR\n',
    ],
    [
      'multiple blank lines with spaces and tabs',
      '---\n\n  \n\t\n---\nconfig:\n  theme: forest\n---\nflowchart LR\n',
      'flowchart LR\n',
    ],
    [
      'CRLF blank line',
      '---\r\n\r\n---\r\nconfig:\r\n  theme: forest\r\n---\r\nflowchart LR\r\n',
      'flowchart LR\r\n',
    ],
    [
      'indented fences with a blank line',
      '  ---\n  \n  ---\n  config:\n    theme: forest\n  ---\n  flowchart LR\n',
      '  flowchart LR\n',
    ],
    [
      'root flow mapping after a blank line and marker',
      '---\n\n---\n{config: {theme: forest}}\n---\nflowchart LR\n',
      'flowchart LR\n',
    ],
  ])('reads the config block after %s (#9231)', (_name, src, rest) => {
    const r = preprocess(src);
    expect(r.frontMatter?.config).toEqual({ theme: 'forest' });
    expect(src.slice(r.bodyStart)).toBe(rest);
    expect(r.diagnostics).toEqual([]);
  });

  it('reads an unknown-key block after a blank line and marker (#9231)', () => {
    const src = '---\n\n---\nfoo: bar\n---\nflowchart LR\n';
    const r = preprocess(src);
    expect(r.frontMatter?.data).toEqual({ foo: 'bar' });
    expect(src.slice(r.bodyStart)).toBe('flowchart LR\n');
    expect(r.diagnostics).toEqual([]);
  });

  it('stays an empty block when blank lines precede the fence and no fence follows (#9231)', () => {
    const src = '---\n\n---\nflowchart LR\n  A --> B\n';
    const r = preprocess(src);
    expect(src.slice(r.bodyStart)).toBe('flowchart LR\n  A --> B\n');
    expect(r.frontMatter?.data).toBeNull();
    expect(r.diagnostics).toEqual([]);
  });

  it('closes at the second fence when a YAML comment is inside the first block (#9231)', () => {
    const src = '---\n# a comment\n---\nconfig:\n  theme: forest\n---\nflowchart LR\n';
    const r = preprocess(src);
    expect(src.slice(r.bodyStart)).toBe('config:\n  theme: forest\n---\nflowchart LR\n');
    expect(r.frontMatter?.data).toBeNull();
    expect(r.diagnostics).toEqual([]);
  });

  it('closes at the first fence after a blank-line marker, not the last (#9231)', () => {
    const src = '---\n\n---\ntitle: a\n---\ndiagram\n---\nmore';
    expect(meta(src)).toEqual({ title: 'a' });
    expect(body(src)).toBe('diagram\n---\nmore');
  });

  it('still closes at the second fence when a non-ASCII space precedes it (D940, #8986)', () => {
    const src = '---\n\u00A0\n---\nconfig:\n  theme: forest\n---\nflowchart LR\n';
    const r = preprocess(src);
    expect(src.slice(r.bodyStart)).toBe('config:\n  theme: forest\n---\nflowchart LR\n');
  });

  // Text that was diagram text before D894/D940 is now config, so the key filter must still see it.
  it('drops a prototype key after the marker', () => {
    const src =
      '---\n---\nconfig:\n  theme: forest\n  __proto__:\n    polluted: true\n---\ngraph TD\n';
    const r = preprocess(src);
    expect(r.frontMatter?.config).toEqual({ theme: 'forest' });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(r.diagnostics.map((d) => [d.code, at(src, d.range.start)])).toEqual([
      ['YAML_UNSAFE_KEY', { line: 4, column: 2 }],
    ]);
  });

  it('drops a prototype key after blank lines and a marker (#9231)', () => {
    const src =
      '---\n\n---\nconfig:\n  theme: forest\n  __proto__:\n    polluted: true\n---\ngraph TD\n';
    const r = preprocess(src);
    expect(r.frontMatter?.config).toEqual({ theme: 'forest' });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(r.diagnostics.map((d) => [d.code, at(src, d.range.start)])).toEqual([
      ['YAML_UNSAFE_KEY', { line: 5, column: 2 }],
    ]);
  });
});

describe('preprocess: front matter diagnostics are at original positions', () => {
  it('reports an unclosed fence at the end, with the opener as related', () => {
    const src = '---\ntitle: foo\ngraph TD\n  A-->B\n';
    const r = preprocess(src);
    expect(r.bodyStart).toBe(src.length);
    expect(r.frontMatter).toBeUndefined();
    expect(r.diagnostics).toEqual([
      {
        severity: 'error',
        code: 'UNCLOSED_FRONT_MATTER',
        message: 'The front matter is never closed. Add a line with `---` after it.',
        range: { start: src.length, end: src.length },
        related: [{ message: 'The front matter starts here.', range: { start: 0, end: 3 } }],
      },
    ]);
  });

  it('points the unclosed-fence opener past leading blank lines and indent', () => {
    const src = '\n\n  ---\n  title: x\n';
    const [d] = preprocess(src).diagnostics;
    expect(d?.message).toBe(
      'The front matter is never closed. Add a line with the same indent and `---` after it.'
    );
    expect(at(src, d?.related?.[0]?.range.start ?? -1)).toEqual({ line: 2, column: 2 });
  });

  it('points an unclosed fence after a byte order mark at the dashes, past the BOM', () => {
    const src = '\uFEFF---\ntitle: x\n';
    const [d] = preprocess(src).diagnostics;
    expect(d?.message).toBe('The front matter is never closed. Add a line with `---` after it.');
    expect(d?.related?.[0]?.range).toEqual({ start: 1, end: 4 });
  });

  it('reports a YAML error at its own line and column', () => {
    const src = '%% leading line\n\n---\ntitle: ok\nconfig:\n  theme: [dark\n---\nflowchart TD\n';
    // A `%%` line before the fence is skipped, so this is front matter (D704).
    expect(preprocess(src).diagnostics.map((d) => [d.code, at(src, d.range.start)])).toEqual([
      ['YAML_SYNTAX', { line: 5, column: 9 }],
    ]);

    const fm =
      '\r\n  ---\r\n  title: ok\r\n  config:\r\n    theme: [dark\r\n  ---\r\nflowchart TD\r\n';
    const r = preprocess(fm);
    expect(r.diagnostics.map((d) => [d.code, at(fm, d.range.start)])).toEqual([
      ['YAML_SYNTAX', { line: 4, column: 11 }],
    ]);
    expect(fm.slice(r.bodyStart)).toBe('flowchart TD\r\n');
  });

  it('reports a dropped prototype key at its position', () => {
    const src = '---\nconfig:\n  __proto__:\n    polluted: true\n---\ngraph TD\n';
    const r = preprocess(src);
    expect(r.frontMatter?.config).toEqual({});
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(r.diagnostics.map((d) => [d.code, at(src, d.range.start)])).toEqual([
      ['YAML_UNSAFE_KEY', { line: 2, column: 2 }],
    ]);
  });
});
