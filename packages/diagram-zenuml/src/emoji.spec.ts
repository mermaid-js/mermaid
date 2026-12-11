import { describe, expect, it } from 'vitest';
import { resolveEmoji } from './emoji.ts';

describe('resolveEmoji', () => {
  it('replaces known shortcodes and keeps other bracket text', () => {
    expect(resolveEmoji('[rocket] go [nosuch] [a, check]')).toBe('🚀 go [nosuch] ✅');
  });

  it('stays linear on a long run of `[` with no `]`', () => {
    const text = '['.repeat(200_000) + 'x';
    const start = Date.now();
    expect(resolveEmoji(text)).toBe(text);
    expect(Date.now() - start).toBeLessThan(500);
  });
});
