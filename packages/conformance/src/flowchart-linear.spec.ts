/**
 * R-PARSE-7: lexing alternating newlines and spaces before a later `direction` keyword stays
 * linear in the input length (a ratio test on CPU time via `linearRatio`).
 */
import { parseFlowchart } from '@mermaid-js/diagram-flowchart/testing';
import { describe, expect, it } from 'vitest';
import { linearRatio } from './linear-time.ts';

describe('flowchart blank-run lexing: linear time before `direction`', () => {
  it('stays linear across alternating newlines and spaces before `direction`', () => {
    const small = 'flowchart TD\nA' + '\n '.repeat(6_000) + '\ndirection TB';
    const large = 'flowchart TD\nA' + '\n '.repeat(24_000) + '\ndirection TB';
    const parsed = parseFlowchart(large);
    expect(parsed.diagnostics).toEqual([]);
    expect(
      linearRatio(
        () => parseFlowchart(small),
        () => parseFlowchart(large)
      )
    ).toBeLessThan(12);
  }, 30_000);
});
