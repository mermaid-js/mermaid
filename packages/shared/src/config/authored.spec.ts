import { describe, expect, it } from 'vitest';
import { authoredColours, hasAuthoredPalette } from './authored.ts';

describe('authoredColours (D766)', () => {
  it('names the theme variables that hold a CSS colour', () => {
    const names = authoredColours({
      themeVariables: { cScale0: '#ff0000', venn1: 'rebeccapurple', fontSize: '16px' },
    });
    expect([...names].sort()).toEqual(['cScale0', 'venn1']);
  });

  it('skips values the theme drops: empty, misspelt, not a string', () => {
    const names = authoredColours({
      themeVariables: { a: '', b: 'redd', c: 3, d: ['#fff'], e: null },
    });
    expect([...names]).toEqual([]);
  });

  it('is empty without theme variables', () => {
    expect(authoredColours({}).size).toBe(0);
    expect(authoredColours({ themeVariables: 'nope' }).size).toBe(0);
  });
});

describe('hasAuthoredPalette (D949)', () => {
  const has = (git: unknown): boolean => hasAuthoredPalette({ themeVariables: { git } }, 'git');

  it('accepts a list of CSS colours and its comma-separated form', () => {
    expect(has(['#ff0000', 'rgb(0, 0, 255)'])).toBe(true);
    expect(has('#ff0000, rgb(0, 0, 255)')).toBe(true);
  });

  it('refuses what the theme drops: an empty list, a misspelt colour, unbalanced brackets', () => {
    for (const git of [[], '', ['redd'], [3], 'rgb(0, 0', undefined]) expect(has(git)).toBe(false);
    expect(hasAuthoredPalette({}, 'git')).toBe(false);
  });

  it('refuses a list with a hole, as the theme does', () => {
    const holed = ['#aa0000'];
    holed.length = 2;
    expect(has(holed)).toBe(false);
  });
});
