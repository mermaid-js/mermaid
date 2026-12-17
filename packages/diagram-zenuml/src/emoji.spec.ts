import { describe, expect, it } from 'vitest';
import { resolveEmoji } from './emoji.ts';

describe('resolveEmoji', () => {
  it('replaces known shortcodes and keeps other bracket text', () => {
    expect(resolveEmoji('[rocket] go [nosuch] [a, check]')).toBe('🚀 go [nosuch] ✅');
  });

  it('gives styling names priority unless colons explicitly request an emoji', () => {
    expect(resolveEmoji('[red] status [red, check] [:red:]')).toBe('[red] status ✅ 🔴');
  });
});
