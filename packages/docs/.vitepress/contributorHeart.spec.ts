import { describe, expect, it } from 'vitest';
import { contributorHeart } from './contributorHeart.js';

describe('contributor heart', () => {
  it.each([0, 1, 18, 99, 356, 357, 358, 500, 1000])(
    'lays out all %i profiles in order',
    (count) => {
      const people = Array.from({ length: count }, (_, i) => i);
      const { rows, columns } = contributorHeart(people);
      expect(rows.flatMap((row) => row.members)).toEqual(people);
      for (const { members, gap } of rows) {
        expect(members.length).toBeGreaterThan(0);
        expect(members.length + gap).toBeLessThanOrEqual(columns);
        if (gap) {
          expect(members.length % 2).toBe(0);
        }
      }
    }
  );

  it('separates the two lobes, fills the middle and tapers to a point', () => {
    const { rows, columns } = contributorHeart(Array.from({ length: 357 }, (_, i) => i));
    expect(rows[0]!.gap).toBeGreaterThan(0);
    expect(rows.some((row) => row.gap === 0 && row.members.length === columns)).toBe(true);
    expect(rows.at(-1)).toEqual({ members: [356], gap: 0 });
  });
});
