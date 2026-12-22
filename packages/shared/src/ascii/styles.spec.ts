import { describe, expect, it } from 'vitest';
import { checkStyle } from '@mermaid-js/core/svg';
import { droppedStyleKeys, ownerFor } from './styles.ts';

describe('ascii label styles', () => {
  it('italicises an oblique label, like italic (#9364)', () => {
    expect(ownerFor('label', checkStyle(['font-style:oblique'])).style?.italic).toBe(true);
    expect(ownerFor('label', checkStyle(['font-style:italic'])).style?.italic).toBe(true);
    expect(ownerFor('label', checkStyle(['font-style:normal'])).style?.italic).toBeUndefined();
    expect(ownerFor('label', checkStyle([])).style?.italic).toBeUndefined();
  });

  it('does not report oblique as a dropped style (#9364)', () => {
    expect(droppedStyleKeys(checkStyle(['font-style:oblique']), false)).toEqual([]);
    expect(droppedStyleKeys(checkStyle(['font-style:italic']), false)).toEqual([]);
    expect(droppedStyleKeys(checkStyle(['font-style:normal']), false)).toEqual([]);
  });
});
