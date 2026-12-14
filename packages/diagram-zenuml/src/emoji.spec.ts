import { describe, expect, it } from 'vitest';
import { resolveEmoji } from './emoji.ts';

describe('resolveEmoji', () => {
  it('replaces known shortcodes and keeps other bracket text', () => {
    expect(resolveEmoji('[rocket] go [nosuch] [a, check]')).toBe('🚀 go [nosuch] ✅');
  });

  it('gives styling names priority unless colons explicitly request an emoji', () => {
    expect(resolveEmoji('[red] status [red, check] [:red:]')).toBe('[red] status ✅ 🔴');
  });

  it('scales linearly on unmatched bracket text', () => {
    const small = '['.repeat(100_000) + 'x';
    const large = small.repeat(8);
    expect(resolveEmoji(small)).toBe(small);
    expect(resolveEmoji(large)).toBe(large);
    const measure = (source: string) => {
      const start = Date.now();
      for (let i = 0; i < 16; i++) resolveEmoji(source);
      return Date.now() - start;
    };
    const samples = Array.from({ length: 5 }, () => [measure(small), measure(large)]);
    expect(Math.min(...samples.map(([sm]) => sm!)) * 16).toBeGreaterThan(
      Math.min(...samples.map(([, lg]) => lg!))
    );
  });
});
