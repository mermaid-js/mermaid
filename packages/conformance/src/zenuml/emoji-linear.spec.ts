import { expect, it } from 'vitest';
import { resolveEmoji } from '@mermaid-js/diagram-zenuml/testing';
import { parseZenuml } from '@mermaid-js/diagram-zenuml';
import { linearRatio } from '../linear-time.ts';
it('scans unmatched emoji brackets in linear time', () => {
  const small = '['.repeat(100000) + 'x',
    large = small.repeat(8);
  expect(resolveEmoji(small)).toBe(small);
  expect(resolveEmoji(large)).toBe(large);
  expect(
    linearRatio(
      () => resolveEmoji(small),
      () => resolveEmoji(large)
    )
  ).toBeLessThan(16);
});
it.each(['<', 'if(\n'])('recovers repeated %j in linear time', (token) => {
  const source = (n: number) => 'zenuml\n' + token.repeat(n) + '"unfinished';
  const small = source(1000),
    large = source(8000);
  expect(
    linearRatio(
      () => parseZenuml(small),
      () => parseZenuml(large)
    )
  ).toBeLessThan(24);
});
