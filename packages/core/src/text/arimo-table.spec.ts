// cspell:disable
// The sans table is read from Arimo (D895). It replaced a table read from macOS Arial and
// Arial Bold 5.01, whose row is kept here as it was on `develop`, so the two can be compared.
import { describe, expect, it } from 'vitest';
import { FACES } from './metrics.ts';
import { builtInRow } from './table.ts';

const ARIAL = {
  ascent: 905,
  descent: 212,
  lineGap: 33,
  regular:
    '7q7q9vfgfgopij5b9999atg87q997q7qfgfgfgfgfgfgfgfgfgfg7q7qg8g8g8fgs7ijijk2k2ijgzlmk27qdwijfgn5k2lmijlmk2ijgzk2ijq8ijijgz7q7q7qd1fg99fgfgdwfgfg7qfgfg6666dw66n5fgfgfgfg99dw7qfgdwk2dwdwdw9a789ag87q99fgfgfgfg78fg99khaafgg800khfcb4f9999999g0ex999999a5fgn6n6n6gzijijijijijijrsk2ijijijij7q7q7q7qk2k2lmlmlmlmlmg8lmk2k2k2k2ijijgzfgfgfgfgfgfgopdwfgfgfgfg7q7q7q7qfgfgfgfgfgfgfgf9gzfgfgfgfgdwfgdw',
  bold: '7q99d6fgfgopk26m9999atg87q997q7qfgfgfgfgfgfgfgfgfgfg9999g8g8g8gzr3k2k2k2k2ijgzlmk27qfgk2gzn5k2lmijlmk2ijgzk2ijq8ijijgz997q99g8fg99fggzfggzfg99gzgz7q7qfg7qopgzgzgzgzatfg99gzfglmfgfgdwat7satg87q99fgfgfgfg7sfg99khaafgg800khfcb4f9999999g0fg999999a5fgn6n6n6gzk2k2k2k2k2k2rsk2ijijijij7q7q7q7qk2k2lmlmlmlmlmg8lmk2k2k2k2ijijgzfgfgfgfgfgfgopfgfgfgfgfg7q7q7q7qgzgzgzgzgzgzgzf9gzgzgzgzgzfggzfg',
};

// U+0020–007E, then U+00A0–00FF, as the rows hold them.
const CODES = [
  ...Array.from({ length: 0x7f - 0x20 }, (_, i) => 0x20 + i),
  ...Array.from({ length: 0x100 - 0xa0 }, (_, i) => 0xa0 + i),
];
const MICRO = 0xb5;

const unpack = (packed: string): number[] =>
  CODES.map((_, i) => parseInt(packed.slice(i * 2, i * 2 + 2), 36));

describe('the Arimo sans table (D895)', () => {
  const arimo = FACES.arimo;

  it('has the Arial vertical metrics', () => {
    expect(arimo?.slice(0, 3)).toEqual([ARIAL.ascent, ARIAL.descent, ARIAL.lineGap]);
  });

  it.each(['regular', 'bold'] as const)(
    'has the Arial %s advances for U+0020–007E and U+00A0–00FF, but bold µ (D897)',
    (weight) => {
      const got = unpack(arimo?.[weight === 'regular' ? 3 : 4] ?? '');
      const want = unpack(ARIAL[weight]);
      const differ = CODES.filter((_, i) => got[i] !== want[i]).map((c) => {
        const i = CODES.indexOf(c);
        return [c.toString(16), want[i], got[i]];
      });
      expect(differ).toEqual(weight === 'bold' ? [[MICRO.toString(16), 576, 600]] : []);
    }
  );

  it('is the row for Arial, Liberation Sans and Helvetica, and there is no other sans row', () => {
    for (const name of ['arimo', 'arial', 'liberation sans', 'helvetica'])
      expect(builtInRow(name), name).toBe(arimo);
    expect(Object.keys(FACES)).not.toContain('arial');
  });

  // Trebuchet MS and Verdana left core; mermaid ships them as mermaid/fonts/*.json (D895).
  it('is one of the only two built-in rows, with Courier New', () => {
    expect(Object.keys(FACES)).toEqual(['arimo', 'courier new']);
    for (const name of ['trebuchet ms', 'verdana']) expect(builtInRow(name), name).toBeUndefined();
  });
});
