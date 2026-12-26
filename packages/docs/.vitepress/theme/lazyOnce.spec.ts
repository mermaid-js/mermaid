import { describe, expect, it } from 'vitest';
import { lazyOnce } from './lazyOnce.js';

describe('lazyOnce', () => {
  it('runs the loader once and shares the result', async () => {
    let runs = 0;
    const load = lazyOnce(async () => ++runs);
    const first = load();
    expect(load()).toBe(first);
    expect(await first).toBe(1);
    expect(await load()).toBe(1);
    expect(runs).toBe(1);
  });

  it('does not run the loader until it is asked for', () => {
    let runs = 0;
    lazyOnce(async () => ++runs);
    expect(runs).toBe(0);
  });

  it('forgets a failed load, so the next call tries again', async () => {
    let runs = 0;
    const load = lazyOnce(async () => {
      if (++runs === 1) {
        throw new Error('chunk failed to load');
      }
      return 'loaded';
    });
    await expect(load()).rejects.toThrow('chunk failed to load');
    expect(await load()).toBe('loaded');
    expect(runs).toBe(2);
  });

  it('gives every caller of a failed load the same rejection', async () => {
    const load = lazyOnce(async () => {
      throw new Error('offline');
    });
    const [first, second] = [load(), load()];
    await expect(first).rejects.toThrow('offline');
    await expect(second).rejects.toThrow('offline');
  });
});
