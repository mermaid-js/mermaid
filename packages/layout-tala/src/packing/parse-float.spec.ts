// Mermaid's own code, under the MIT License: see the NOTICE file.

// Go's `strconv.ParseFloat(s, 64)` on the forms a corner radius can take. The expected values are
// what Go 1.27.4 returns for each text.
import { describe, expect, it } from 'vitest';
import { parseGoFloat } from './parse-float.ts';

describe('parseGoFloat', () => {
  it.each([
    ['0', 0],
    ['10', 10],
    ['-1', -1],
    ['+2.5', 2.5],
    ['1.', 1],
    ['.5', 0.5],
    ['1e2', 100],
    ['1E-2', 0.01],
    ['NaN', NaN],
    ['nan', NaN],
    ['inf', Infinity],
    ['-Infinity', -Infinity],
    ['+INF', Infinity],
    ['0x1p-2', 0.25],
    ['0x1.8p1', 3],
    ['0x_1p0', 1],
    ['0X1_0p0', 16],
    ['-0x1p+4', -16],
    ['1_0', 10],
    ['1_0.5', 10.5],
    ['1.0_5', 1.05],
    ['1e1_0', 1e10],
    ['0_1', 1],
    ['1_0e2', 1000],
    ['0x1p1_0', 1024],
    ['0x1.0_8p0', 1.03125],
    // Scaled exactly: Go's subnormals, its ties to even, and a zero mantissa (review of #1503).
    ['0x10p-1078', 5e-324],
    ['0x3p-1076', 5e-324],
    ['0x1p-1075', 0],
    ['0x0p1024', 0],
    ['0x0p99999', 0],
    ['-0x0p0', -0],
    ['0x9Fd8bB3ADd.765D27CEF128cP-1042', 1.456826394169892e-302],
  ])('reads %s', (text, want) => {
    expect(parseGoFloat(text)).toBe(want);
  });

  it.each([
    '',
    '.',
    'e1',
    '1e',
    '_1',
    '1_',
    '1._5',
    '1_.5',
    '1.5_',
    '+_1',
    '0x1._8p0',
    '1e+_1',
    '0x1p_1',
    'not-a-radius',
    '+nan',
    'infinit',
    '0x1',
    '0x1p',
    '0x1__0p0',
    '0x1_p0',
    '0x.p1',
    '1e400',
    '0x1.fffffffffffff8p1023',
    ' 1',
  ])('refuses %j, as Go does', (text) => {
    expect(parseGoFloat(text)).toBeUndefined();
  });
});
