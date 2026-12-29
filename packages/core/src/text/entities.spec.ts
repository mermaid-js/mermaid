import { describe, expect, it } from 'vitest';
import { decodeXmlEntities } from './entities.ts';
import { decodeAttributeEntities, decodeEntities, entityAt } from './index.ts';

describe('decodeEntities', () => {
  it('decodes the ASCII punctuation names authors use to escape syntax (#396)', () => {
    const names =
      'colon semi vert verbar lpar rpar lsqb rsqb lcub rcub num excl quest commat equals plus comma period sol bsol grave lowbar percnt dollar ast';
    const source = names
      .split(' ')
      .map((name) => `&${name};`)
      .join('');
    expect(decodeEntities(source)).toBe(':;||()[]{}#!?@=+,./\\`_%$*');
  });

  it('decodes named, decimal and hex references between other text', () => {
    expect(decodeEntities('a &lt; b &amp;&amp; c &#35;1 &#x41;&hearts;')).toBe('a < b && c #1 A♥');
  });

  it('leaves an unknown name and a bare ampersand as written', () => {
    expect(decodeEntities('R&D &bogus; &; &colon')).toBe('R&D &bogus; &; &colon');
  });

  it('decodes once: a decoded ampersand does not start a new reference', () => {
    expect(decodeEntities('&amp;lt;')).toBe('&lt;');
  });

  it('returns text without an ampersand unchanged', () => {
    expect(decodeEntities('plain #colon; text')).toBe('plain #colon; text');
  });

  // As HTML reads text content (D709, #1313): numeric references and legacy names need no `;`.
  it('decodes numeric references without a semicolon', () => {
    expect(decodeEntities('a &#60 b &#x3c c &#X3C; &#60;')).toBe('a < b < c < <');
  });

  it('decodes a legacy name without a semicolon, also as the prefix of a longer word', () => {
    expect(decodeEntities('raw &lt x &gt &amp &quot &copy 2026')).toBe('raw < x > & " © 2026');
    expect(decodeEntities('&ltx &amplifier &times3')).toBe('<x &lifier ×3');
  });

  it('keeps names without a legacy form, unknown names and Mermaid escapes as written', () => {
    expect(decodeEntities('&apos &bogus &hearts &colon #lt x &# &#x')).toBe(
      '&apos &bogus &hearts &colon #lt x &# &#x'
    );
  });

  it('decodes a name written with its semicolon before trying a legacy prefix', () => {
    expect(decodeEntities('&times; &timesx &ltx;')).toBe('× ×x <x;');
  });

  it('is 1-argument so Array.prototype.map(decodeEntities) works cleanly', () => {
    expect(['a &amp; b', 'c &lt; d', 'x &copy 2026'].map(decodeEntities)).toEqual([
      'a & b',
      'c < d',
      'x © 2026',
    ]);
  });
});

describe('decodeAttributeEntities', () => {
  it('preserves query parameters followed by = or alphanumeric characters', () => {
    expect(
      decodeAttributeEntities('https://x.io?a=1&region=us&copy=2&para=3&times=4&lt=5&lt2=5&ltx;')
    ).toBe('https://x.io?a=1&region=us&copy=2&para=3&times=4&lt=5&lt2=5&ltx;');
  });

  it('decodes semicolon-terminated references in a single pass', () => {
    expect(
      decodeAttributeEntities('https://x.io?a=1&amp;ok=1&amp;copy=2&#38;n=2&#x26;h=3&copy;=2')
    ).toBe('https://x.io?a=1&ok=1&copy=2&n=2&h=3©=2');
  });

  it('decodes semicolon-less numeric references', () => {
    expect(decodeAttributeEntities('https://x.io?a=1&#38b=2&#38=2&#x26g=2&#x26b=2')).toBe(
      'https://x.io?a=1&b=2&=2&g=2ɫ=2'
    );
  });

  it('decodes semicolon-less legacy names followed by non-= punctuation or end of string', () => {
    expect(decodeAttributeEntities('https://x.io?a=1&amp/b&lt_min=5&apos/b&copy')).toBe(
      'https://x.io?a=1&/b<_min=5&apos/b©'
    );
  });

  it('is 1-argument so Array.prototype.map(decodeAttributeEntities) works cleanly', () => {
    expect(['a&amp;b', 'a&copy=2', 'a&#38b=2'].map(decodeAttributeEntities)).toEqual([
      'a&b',
      'a&copy=2',
      'a&b=2',
    ]);
  });
});

describe('decodeXmlEntities', () => {
  it('decodes only semicolon-terminated references and preserves URL query parameters', () => {
    expect(decodeXmlEntities('https://x.io?a=1&region=us&copy=2&amp;ok=1&lt_min=5')).toBe(
      'https://x.io?a=1&region=us&copy=2&ok=1&lt_min=5'
    );
  });
});

describe('entityAt with attribute mode', () => {
  it('follows HTML attribute rules for semicolon-less references', () => {
    expect(entityAt('&amp/b', 0, 'attribute')).toEqual(['&', 4]);
    expect(entityAt('&lt_min=5', 0, 'attribute')).toEqual(['<', 3]);
    expect(entityAt('&#38b=2', 0, 'attribute')).toEqual(['&', 4]);
    expect(entityAt('&copy', 0, 'attribute')).toEqual(['©', 5]);
    expect(entityAt('&copy;', 0, 'attribute')).toEqual(['©', 6]);
    for (const ref of ['&copy=2', '&region=us', '&lt2=5', '&ltx;', '&apos/b']) {
      expect(entityAt(ref, 0, 'attribute')).toBeUndefined();
    }
  });
});

describe('entityAt with xml', () => {
  it('needs the ";" and reads a name whole, as XML does', () => {
    expect(entityAt('&lt;', 0, true)).toEqual(['<', 4]);
    expect(entityAt('&#169;', 0, true)).toEqual(['©', 6]);
    for (const ref of ['&lt', '&ltx;', '&copyx;', '&#169', '&#x3c']) {
      expect(entityAt(ref, 0, true)).toBeUndefined();
    }
  });
});
