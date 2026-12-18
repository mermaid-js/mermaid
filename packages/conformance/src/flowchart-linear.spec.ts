/**
 * R-PARSE-7: lexing alternating newlines and spaces before a later `direction` keyword stays
 * linear in the input length (an 8× ratio test on CPU time via `linearRatio`, pitfalls #5).
 */
import { flowchartTokens, parseFlowchart } from '@mermaid-js/diagram-flowchart/testing';
import { describe, expect, it } from 'vitest';
import { linearRatio } from './linear-time.ts';

describe('flowchart blank-run lexing: linear time before `direction`', () => {
  it('stays linear across alternating newlines and spaces before `direction`', () => {
    const small = 'flowchart TD\nA' + '\n '.repeat(3_000) + '\ndirection TB';
    const large = 'flowchart TD\nA' + '\n '.repeat(24_000) + '\ndirection TB';
    expect(flowchartTokens(large).length).toBe(48_009);
    const parsed = parseFlowchart(large);
    expect(parsed.diagnostics).toEqual([]);
    expect(
      linearRatio(
        () => parseFlowchart(small),
        () => parseFlowchart(large)
      )
    ).toBeLessThan(24);
  }, 30_000);
});
