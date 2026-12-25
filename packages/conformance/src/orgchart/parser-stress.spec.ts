import { parseOrgChart } from '@mermaid-js/diagram-orgchart/testing';
import { describe, expect, it } from 'vitest';
import { linearRatio } from '../linear-time.ts';

describe('orgchart parser scaling', () => {
  it('handles many same-line accessibility descriptions in linear time', () => {
    const source = (count: number) => `orgchart\n  CEO\n${'accDescr {} '.repeat(count)}\n`;
    const small = source(500);
    const large = source(4_000);
    expect(
      linearRatio(
        () => parseOrgChart(small),
        () => parseOrgChart(large)
      )
    ).toBeLessThan(24);
  }, 60_000);
});
