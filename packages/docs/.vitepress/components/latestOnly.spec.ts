import { describe, expect, it } from 'vitest';
import { latestOnly } from './latestOnly.js';

describe('latestOnly', () => {
  it('keeps only the newest run current', () => {
    const runs = latestOnly();
    const first = runs.begin();
    expect(first()).toBe(true);
    const second = runs.begin();
    expect(first()).toBe(false);
    expect(second()).toBe(true);
  });

  it('lets the late result of an older run be dropped', async () => {
    const runs = latestOnly();
    let shown = '';
    const show = async (value: string, delay: number) => {
      const isCurrent = runs.begin();
      await new Promise((resolve) => setTimeout(resolve, delay));
      if (isCurrent()) {
        shown = value;
      }
    };
    await Promise.all([show('old', 20), show('new', 1)]);
    expect(shown).toBe('new');
  });
});
