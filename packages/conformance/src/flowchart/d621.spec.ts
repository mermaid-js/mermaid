import { describe, expect, it } from 'vitest';
import type { JisonLexerOracle, JisonRule } from '../jison/oracle.ts';
import type { Oracle, OracleResult } from '../oracle.ts';
import { D621_RULES, d621Oracle } from './d621.ts';

const ACCEPTED: OracleResult = { accepted: true, diagramType: 'flowchart-v2', db: {} };

/** An oracle that answers without v12, and records what it was asked. */
function fakeOracle(asked: string[]): Oracle {
  return {
    version: '12.2.0-fake',
    detect: (text) => (text.startsWith('flowchart') ? 'flowchart-v2' : undefined),
    parse: (text) => {
      asked.push(text);
      return Promise.resolve(ACCEPTED);
    },
  };
}

describe('d621Oracle', () => {
  it('parses with the oracle it is given, under D621_RULES in the lexer it is given', async () => {
    const asked: string[] = [];
    const under: Readonly<Record<number, JisonRule>>[] = [];
    const lexer: Pick<JisonLexerOracle, 'withRules'> = {
      withRules: (rules, run) => {
        under.push(rules);
        return run();
      },
    };
    const d621 = d621Oracle(fakeOracle(asked), lexer);

    expect(d621.version).toBe('12.2.0-fake');
    expect(d621.detect('flowchart TB')).toBe('flowchart-v2');
    expect(await d621.parse('flowchart TB\na e1@--> b')).toBe(ACCEPTED);
    expect(asked).toEqual(['flowchart TB\na e1@--> b']);
    expect(under).toEqual([D621_RULES]);
  });
});
