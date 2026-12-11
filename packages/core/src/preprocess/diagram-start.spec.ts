import { describe, expect, it } from 'vitest';
import { diagramStart, preprocess } from './index.ts';

const rest = (src: string) => src.slice(diagramStart(src, preprocess(src)));

describe('diagramStart', () => {
  it.each([
    ['plain', 'graph TD\nA-->B', 'graph TD\nA-->B'],
    ['leading blanks', '\n\n  \tgraph TD', 'graph TD'],
    ['unicode spaces, as v12 \\s', ' ﻿ graph TD', 'graph TD'],
    ['front matter', '---\ntitle: x\n---\n\nflowchart LR', 'flowchart LR'],
    ['a comment before front matter (D704)', '%% c\n---\ntitle: x\n---\npie', 'pie'],
    [
      'a directive before front matter (D705)',
      '%%{init: {}}%%\n\n---\ntitle: x\n---\n%% c\n%%{wrap}%%\npie',
      'pie',
    ],
    ['comments', '%% one\n  %% two\r\n%%\nflowchart LR', 'flowchart LR'],
    ['directive', '%%{init: {"theme": "classic-dark"}}%%\ngraph TD', 'graph TD'],
    ['directive then keyword on one line', '%%{wrap}%%graph TD', 'graph TD'],
    ['several directives', '%%{wrap}%% %%{init: {}}%%\n%% c\ngraph TD', 'graph TD'],
    ['multi-line directive', '%%{init: {\n"theme": "classic-dark"\n}}%%\ngraph TD', 'graph TD'],
    ['directive inside a comment', '%% note %%{wrap}%%\ngraph TD', 'graph TD'],
    [
      'directive opened in a comment, closed on a later line',
      '%% note %%{init: {\n"theme": "classic-dark"}}%%\ngraph TD',
      'graph TD',
    ],
    ['directive after the keyword', 'graph TD\n%%{wrap}%%\nA-->B', 'graph TD\n%%{wrap}%%\nA-->B'],
    ['only trivia', '%% c\n%%{wrap}%%\n  ', ''],
    [
      'a second front-matter block (#8985)',
      '---\ntitle: A\n---\n---\nconfig:\n  theme: forest\n---\npacket\n0-7: "a"\n',
      'packet\n0-7: "a"\n',
    ],
    [
      'a blank line between two front-matter blocks',
      '---\ntitle: A\n---\n\n---\nconfig:\n  theme: forest\n---\npie\n',
      'pie\n',
    ],
    [
      'a comment between two front-matter blocks',
      '---\ntitle: A\n---\n%% note\n---\nconfig:\n  theme: forest\n---\npie\n',
      'pie\n',
    ],
    [
      'a directive between two front-matter blocks',
      '---\ntitle: A\n---\n%%{init: {"theme": "forest"}}%%\n---\nconfig:\n  x: 1\n---\npie\n',
      'pie\n',
    ],
    [
      'two front-matter blocks with CRLF',
      '---\r\ntitle: A\r\n---\r\n---\r\nconfig:\r\n  theme: forest\r\n---\r\npacket\r\n',
      'packet\r\n',
    ],
    [
      'an indented second opener closed at column 0',
      '---\ntitle: A\n---\n   ---\n   config:\n     theme: forest\n---\npacket\n',
      'packet\n',
    ],
    // v12 anyCommentRegex removed a `%%{` line that held no directive (#208).
    ['an opener without a name', '%%{}%%\n%%{ "a"\ngraph TD', 'graph TD'],
    [
      'a comment line after an opener: the rest is text (v12 failed in the grammar)',
      '%%{\n%% c\ninit: {}}%%\ngraph TD',
      'init: {}}%%\ngraph TD',
    ],
  ])('%s', (_name, src, expected) => {
    expect(rest(src)).toBe(expected);
  });

  it('reads the first block only and drops the keys in the second (#8985)', () => {
    const src =
      '---\ntitle: A\nconfig:\n  theme: dark\n---\n---\nconfig:\n  theme: forest\n---\npacket\n';
    const pre = preprocess(src);
    expect(pre.frontMatter?.title).toBe('A');
    expect(pre.frontMatter?.config).toEqual({ theme: 'dark' });
    expect(src.slice(pre.bodyStart)).toBe('---\nconfig:\n  theme: forest\n---\npacket\n');
    expect(rest(src)).toBe('packet\n');
  });

  it('leaves a third front-matter block for detection to reject', () => {
    const src =
      '---\ntitle: A\n---\n---\nconfig:\n  theme: forest\n---\n---\ntitle: B\n---\npacket\n';
    expect(rest(src)).toBe('---\ntitle: B\n---\npacket\n');
  });

  it('does not treat a stray or unclosed --- as a second block', () => {
    expect(rest('---\ntitle: A\n---\n---\npacket\n')).toBe('---\npacket\n');
    expect(rest('---\ntitle: A\n---\n---')).toBe('---');
    expect(rest('---\ntitle: A\n---\n--- x\npacket\n')).toBe('--- x\npacket\n');
  });

  it('does not strip a second block whose closer is indented with the opener', () => {
    const src = '---\ntitle: A\n---\n   ---\n   config:\n     theme: forest\n   ---\npacket\n';
    expect(rest(src)).toBe('---\n   config:\n     theme: forest\n   ---\npacket\n');
  });
});
