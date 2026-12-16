import { describe, expect, it } from 'vitest';
import {
  foldPathEnd,
  isJsonWordChar,
  isYamlKeywordStatement,
  quotedStringEnd,
} from './json-fold.ts';

describe('isJsonWordChar', () => {
  it('accepts letters, digits, hyphen and underscore', () => {
    for (const ch of ['a', 'Z', '0', '9', '-', '_']) {
      expect(isJsonWordChar(ch.charCodeAt(0)), ch).toBe(true);
    }
  });

  it('rejects punctuation and white space', () => {
    for (const ch of [' ', ':', '.', '$', '[', '@', '"']) {
      expect(isJsonWordChar(ch.charCodeAt(0)), ch).toBe(false);
    }
  });
});

describe('quotedStringEnd', () => {
  it('stops right after the closing quote', () => {
    const src = '  "hello" rest';
    expect(quotedStringEnd(src, 2)).toBe(9);
  });

  it('skips escaped quotes and backslashes', () => {
    const src = '"a\\"b\\\\c" tail';
    expect(quotedStringEnd(src, 0)).toBe(9);
  });

  it('stops at line end when unclosed (LF and CRLF)', () => {
    expect(quotedStringEnd('"unclosed\nnext"', 0)).toBe(9);
    expect(quotedStringEnd('"unclosed\r\nnext"', 0)).toBe(9);
  });

  it('stops at line end when a trailing backslash precedes the line break', () => {
    expect(quotedStringEnd('"abc\\\nnext"', 0)).toBe(5);
    expect(quotedStringEnd('"abc\\', 0)).toBe(5);
  });
});

describe('foldPathEnd', () => {
  it('returns the offset of @{ for dotted, indexed and root paths', () => {
    expect(foldPathEnd('$.fruits[2].nutrients_1@{ view: collapsed }', 0)).toBe(23);
    expect(foldPathEnd('  a.b@{ view: expanded }', 2)).toBe(5);
  });

  it('allows quoted keys containing spaces, escapes or punctuation', () => {
    const src = 'a["hello world \\"x\\""]@{ view: collapsed }';
    expect(foldPathEnd(src, 0)).toBe(22);
  });

  it('returns -1 when empty, not followed by @{, or interrupted by non-path text', () => {
    expect(foldPathEnd('@{ view: collapsed }', 0)).toBe(-1);
    expect(foldPathEnd('a.b', 0)).toBe(-1);
    expect(foldPathEnd('a.b@foo', 0)).toBe(-1);
    expect(foldPathEnd('a.b @{ view: collapsed }', 0)).toBe(-1);
    expect(foldPathEnd('["unclosed\n@{ view: collapsed }', 0)).toBe(-1);
  });
});

describe('isYamlKeywordStatement', () => {
  it('recognises the four statement keywords when followed by an operand, EOL or %%', () => {
    for (const kw of ['direction', 'classDef', 'class', 'style']) {
      expect(isYamlKeywordStatement(`${kw} LR`, kw, kw.length), `${kw} operand`).toBe(true);
      expect(isYamlKeywordStatement(`${kw}`, kw, kw.length), `${kw} EOF`).toBe(true);
      expect(isYamlKeywordStatement(`${kw}\nnext`, kw, kw.length), `${kw} LF`).toBe(true);
      expect(isYamlKeywordStatement(`${kw}\r\nnext`, kw, kw.length), `${kw} CRLF`).toBe(true);
      expect(isYamlKeywordStatement(`${kw}%% comment`, kw, kw.length), `${kw} %%`).toBe(true);
    }
  });

  it('rejects non-statement words', () => {
    expect(isYamlKeywordStatement('name value', 'name', 4)).toBe(false);
    expect(isYamlKeywordStatement('toString value', 'toString', 8)).toBe(false);
  });

  it('rejects YAML mappings and comments after a statement keyword', () => {
    expect(isYamlKeywordStatement('style: red', 'style', 5)).toBe(false);
    expect(isYamlKeywordStatement('style   : red', 'style', 5)).toBe(false);
    expect(isYamlKeywordStatement('direction # yaml comment', 'direction', 9)).toBe(false);
    expect(isYamlKeywordStatement('class\t# yaml comment', 'class', 5)).toBe(false);
  });
});
