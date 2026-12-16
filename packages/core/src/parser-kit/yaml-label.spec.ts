import { describe, expect, it } from 'vitest';
import { parseYaml } from '../preprocess/yaml.ts';
import { yamlLabelRange } from './yaml-label.ts';

const labelOf = (src: string, key = 'label'): string | undefined => {
  const r = yamlLabelRange(src, parseYaml(src, { tree: true }).root, key);
  return r && src.slice(r.start, r.end);
};

describe('yamlLabelRange (D944)', () => {
  it.each([
    ['label: Hello world', 'Hello world'],
    ['label: "Hello"', 'Hello'],
    ["label: 'it''s'", "it''s"],
    ['shape: rect\nlabel:  spaced  ', 'spaced'],
    ['label: |\n  block', undefined],
    ['label: ""', undefined],
    ['label: null', undefined],
    ['label: [a, b]', undefined],
    ['shape: rect', undefined],
    ['- label: a', undefined],
  ])('%j → %j', (src, expected) => {
    expect(labelOf(src)).toBe(expected);
  });

  it('reads another key', () => {
    expect(labelOf('alias: Bob', 'alias')).toBe('Bob');
  });

  it('maps the range with `at`', () => {
    const src = 'label: Hi';
    const root = parseYaml(src, { tree: true }).root;
    expect(yamlLabelRange(src, root, 'label', () => undefined)).toBeUndefined();
    expect(yamlLabelRange(src, root, 'label', (r) => r)).toEqual({ start: 7, end: 9 });
  });
});
