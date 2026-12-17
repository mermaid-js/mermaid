import { describe, expect, it } from 'vitest';
import { parseArgs } from './args.ts';

describe('parseArgs', () => {
  it('parses positional arguments, boolean flags, and inline or spaced option values', () => {
    const parsed = parseArgs([
      'first',
      '--verbose',
      '--format=json',
      '--runs',
      '5',
      '--enabled=true',
      '--disabled=false',
      '--tags',
      'alpha, beta, , gamma',
      '--trailing-flag',
      'second',
    ]);

    expect(parsed.positional).toEqual(['first']);
    expect(parsed.flag('verbose')).toBe(true);
    expect(parsed.flag('enabled')).toBe(true);
    expect(parsed.flag('disabled')).toBe(false);
    expect(parsed.flag('missing')).toBe(false);
    expect(parsed.get('format')).toBe('json');
    expect(parsed.get('trailing-flag')).toBe('second');
    expect(parsed.get('missing')).toBeUndefined();
    expect(parsed.num('runs', 1)).toBe(5);
    expect(parsed.num('missing', 10)).toBe(10);
    expect(parsed.list('tags')).toEqual(['alpha', 'beta', 'gamma']);
    expect(parsed.list('missing')).toBeUndefined();
  });

  it('treats an option at the end of argv or followed by another option as a flag', () => {
    const parsed = parseArgs(['--first', '--second', 'val', '--last']);

    expect(parsed.positional).toEqual([]);
    expect(parsed.flag('first')).toBe(true);
    expect(parsed.get('first')).toBeUndefined();
    expect(parsed.get('second')).toBe('val');
    expect(parsed.flag('last')).toBe(true);
    expect(parsed.get('last')).toBeUndefined();
  });
});
