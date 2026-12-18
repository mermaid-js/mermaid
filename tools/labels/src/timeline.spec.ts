import { describe, expect, it } from 'vitest';
import { lastLabeled, missingLabels, withOlder } from './timeline.ts';

const event = (name: string, createdAt: string) => ({ createdAt, label: { name } });

describe('label times from the timeline (D954)', () => {
  it('keeps the last time each label was added', () => {
    expect(
      lastLabeled([
        event('a', '2026-01-01'),
        null,
        event('a', '2026-02-01'),
        event('b', '2026-01-05'),
      ])
    ).toEqual({ a: '2026-02-01', b: '2026-01-05' });
  });

  it('names the current labels whose addition the pages read so far do not show', () => {
    expect(missingLabels(['a', 'b', 'c'], { a: '2026-02-01' })).toEqual(['b', 'c']);
  });

  it('folds an older page in without overriding what newer pages know', () => {
    const newer = { a: '2026-02-01' };
    expect(withOlder(newer, [event('a', '2025-01-01'), event('b', '2025-06-01')])).toEqual({
      a: '2026-02-01',
      b: '2025-06-01',
    });
  });
});
