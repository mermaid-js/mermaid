import { describe, expect, it } from 'vitest';
import { inlineSpans } from './inline.ts';
import { labelTagRanges } from './label-tags.ts';

const spans = (image?: 'loose') =>
  inlineSpans([], () => undefined, 'ascii', undefined, [], { image, securityLevel: 'loose' });
const tags = (source: string, markdown: boolean, inline = spans()): string[] =>
  [...labelTagRanges(source, markdown, inline)].map(({ start, end }) => source.slice(start, end));

describe('labelTagRanges', () => {
  it('finds formatting tags and anchors, not other text that starts with <', () => {
    expect(tags('a <b>bold</b> < c <i>x</i>', false)).toEqual(['<b>', '</b>', '<i>', '</i>']);
    expect(tags('<a href="https://example.com">go</a> <q>', false)).toEqual([
      '<a href="https://example.com">',
      '</a>',
    ]);
  });

  it('skips anchors without link settings, and images unless they are on', () => {
    const none = { ...spans(), link: undefined };
    expect(tags('<a href="https://example.com">go</a>', false, none)).toEqual([]);
    expect(tags('<img src="https://example.com/i.png"/>', false)).toEqual([]);
    expect(tags('x <img src="https://example.com/i.png"/> y', false, spans('loose'))).toEqual([
      '<img src="https://example.com/i.png"/>',
    ]);
  });

  it('in Markdown, leaves tags inside code spans and after escapes alone', () => {
    expect(tags('`<b>` \\<b> <b>x</b>', true)).toEqual(['<b>', '</b>']);
    expect(tags('`<b>` <b>x</b>', false)).toEqual(['<b>', '<b>', '</b>']);
  });
});
