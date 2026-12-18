import { describe, expect, it, vi } from 'vitest';
import { esc, RE_INVALID_XML } from './escape.ts';

describe('esc', () => {
  it('escapes markup characters', () => {
    expect(esc('a & <b> "c"')).toBe('a &amp; &lt;b&gt; &quot;c&quot;');
  });

  it('drops exactly the characters RE_INVALID_XML rejects', () => {
    for (let c = 0; c <= 0xffff; c++) {
      const ch = String.fromCharCode(c);
      if ('&<>"'.includes(ch)) continue;
      expect(esc(ch) === '', `U+${c.toString(16)}`).toBe(RE_INVALID_XML.test(ch));
    }
  });

  it('keeps surrogate pairs and drops lone halves', () => {
    expect(esc('😀')).toBe('😀');
    expect(esc('a\ud83db\ude00c')).toBe('abc');
  });

  it('ignores enumerable Object.prototype properties during lazy init and after cleanup', async () => {
    vi.resetModules();
    const proto = Object.prototype as Record<string, unknown>;
    Object.defineProperty(proto, '1st', {
      value: 'first',
      enumerable: true,
      configurable: true,
      writable: true,
    });
    let freshEsc: (text: string) => string;
    try {
      ({ esc: freshEsc } = await import('./escape.ts'));
      expect(freshEsc('1 & 2')).toBe('1 &amp; 2');
    } finally {
      delete proto['1st'];
    }
    expect(freshEsc('1 & 2')).toBe('1 &amp; 2');
  });
});
