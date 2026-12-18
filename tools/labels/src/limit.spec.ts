import { describe, expect, it } from 'vitest';
import { collapse } from './limit.ts';

const diagrams = (n: number) => Array.from({ length: n }, (_, i) => `diagram: d${i}`);

describe('the family limit (D954)', () => {
  it('leaves four labels of a family alone', () => {
    expect(collapse([...diagrams(4), 'area: docs'])).toEqual({ remove: [], add: [] });
  });

  it("replaces five or more with the family's several label", () => {
    expect(collapse([...diagrams(5), 'area: docs'])).toEqual({
      remove: diagrams(5),
      add: ['diagram: several'],
    });
  });

  it('does not add several twice, and finishes a collapse that was cut short', () => {
    expect(collapse([...diagrams(4), 'diagram: several'])).toEqual({
      remove: diagrams(4),
      add: [],
    });
    expect(collapse(['diagram: d0', 'diagram: several'])).toEqual({
      remove: ['diagram: d0'],
      add: [],
    });
    expect(collapse(['diagram: several', 'area: docs'])).toEqual({ remove: [], add: [] });
    expect(collapse([...diagrams(5), 'diagram: several'])).toEqual({
      remove: diagrams(5),
      add: [],
    });
  });

  it('handles each family on its own', () => {
    const areas = ['parser', 'layout', 'rendering', 'theming', 'config'].map((a) => `area: ${a}`);
    expect(collapse([...areas, 'plugin: math', 'needs: triage'])).toEqual({
      remove: areas,
      add: ['area: several'],
    });
  });
});
