import { describe, expect, it } from 'vitest';
import siteData from '../public/v13-demo/site-data.json' with { type: 'json' };
import {
  assertHeadline,
  formatBytes,
  formatMs,
  formatRatio,
  measuredHeadline,
  median,
  pageBytes,
  speedup,
  type SiteData,
} from './v13Demo.js';

const { speed, size } = siteData as unknown as SiteData;

describe('v13 demo data', () => {
  it('does not claim more than was measured', () => {
    expect(() => assertHeadline(speed)).not.toThrow();
    expect(speed.headline).toBeLessThanOrEqual(measuredHeadline(speed.race));
  });

  it('keeps the large diagram out of the headline', () => {
    const large = speed.race.filter((entry) => entry.headline === false);
    expect(large).toHaveLength(1);
    expect(speedup(large[0]!)).toBeGreaterThan(measuredHeadline(speed.race));
  });

  it('rejects a headline above the best everyday diagram', () => {
    expect(() => assertHeadline({ ...speed, headline: measuredHeadline(speed.race) + 1 })).toThrow(
      /speed\.headline/
    );
  });
});

describe('v13 demo helpers', () => {
  it('rounds a speed-up down', () => {
    expect(speedup({ v12Ms: 198.203, v13Ms: 1.75 })).toBe(113);
    expect(formatRatio(82.9)).toBe('82');
    expect(formatRatio(9.99)).toBe('9.9');
  });

  it('takes the median of odd and even samples', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it('formats milliseconds', () => {
    expect(formatMs(1.75)).toBe('1.75');
    expect(formatMs(45.442)).toBe('45.4');
    expect(formatMs(3769.12)).toBe('3,769');
  });
});

describe('v13 demo sizes', () => {
  it('counts a shared file once', () => {
    const table = { fileBytes: [100, 10, 20, 5], core: [0], diagrams: { a: [1, 2], b: [2, 3] } };
    expect(pageBytes(table, [])).toBe(100);
    expect(pageBytes(table, ['a'])).toBe(130);
    expect(pageBytes(table, ['a', 'b'])).toBe(135);
    expect(pageBytes(table, ['missing'])).toBe(100);
  });

  it('has a consistent table for each version', () => {
    for (const table of [size.v12, size.v13]) {
      const used = new Set([...table.core, ...Object.values(table.diagrams).flat()]);
      expect([...used].sort((a, b) => a - b)).toEqual(table.fileBytes.map((_, index) => index));
      for (const files of Object.values(table.diagrams)) {
        expect(files.some((file) => table.core.includes(file))).toBe(false);
      }
    }
  });

  it('loads less for a flowchart page in v13 than in v12', () => {
    expect(pageBytes(size.v13, ['flowchart'])).toBeLessThan(pageBytes(size.v12, ['flowchart']));
  });

  it('formats bytes', () => {
    expect(formatBytes(165685)).toBe('165,685 B');
  });
});
