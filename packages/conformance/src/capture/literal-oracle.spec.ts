import { describe, expect, it } from 'vitest';
import { literalOracle } from './literal-oracle.ts';

describe('the literal oracle', () => {
  const oracle = literalOracle({
    'pie\n"a" : 1': { diagramType: 'pie', db: {} },
    'pie\n"a" 1': { error: 'Parsing failed' },
  });

  it('answers the sources it was given', async () => {
    expect(await oracle.parse('pie\n"a" : 1')).toEqual({
      accepted: true,
      diagramType: 'pie',
      db: {},
    });
    expect(await oracle.parse('pie\n"a" 1')).toEqual({ accepted: false, error: 'Parsing failed' });
    expect(oracle.detect('pie\n"a" : 1')).toBe('pie');
  });

  it('refuses any other source', () => {
    expect(() => oracle.parse('pie')).toThrow('no literal v12 answer for "pie"');
  });
});
