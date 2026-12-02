import { describe, expect, it } from 'vitest';
import { inputHash } from '../divergences.ts';
import type { Oracle } from '../oracle.ts';
import { CAPTURERS, captureItems } from './capture.ts';
import { Fields } from './fields.ts';

/** Every kind but `tokens`, whose capturer runs v12's lexers, which only the command loads. */
const noTokens = { parse: CAPTURERS.parse, grammar: CAPTURERS.grammar };
const parseOnly = { capturers: noTokens };

/** A stand-in for v12: accepts sources that start with `pie`, and parses them in order. */
function stubOracle(): Oracle & { parsed: string[] } {
  const parsed: string[] = [];
  return {
    version: '12.2.0',
    parsed,
    detect: (text) => (text.startsWith('pie') ? 'pie' : undefined),
    parse: (text) => {
      parsed.push(text);
      return Promise.resolve(
        text.startsWith('pie')
          ? { accepted: true, diagramType: 'pie', db: {} }
          : { accepted: false, error: `No diagram type detected for ${text}` }
      );
    },
  };
}

describe('captureItems', () => {
  it("keys each item by id and input hash, with v12's verdict, sorted by id", async () => {
    const lines = await captureItems(
      [
        { id: 'b', source: 'pie\n"a" : 1' },
        { id: 'a', source: 'nope' },
      ],
      stubOracle(),
      parseOnly
    );
    expect(lines).toEqual([
      {
        id: 'a',
        hash: inputHash('nope'),
        parse: { accepted: false, error: 'No diagram type detected for nope' },
        grammar: null,
      },
      {
        id: 'b',
        hash: inputHash('pie\n"a" : 1'),
        parse: { accepted: true, diagramType: 'pie' },
        grammar: null,
      },
    ]);
  });

  it("asks v12 what the type's grammar specs ask beyond the parse", async () => {
    // The architecture grammar specs give v12 the header it knows, `architecture-beta`.
    const oracle = stubOracle();
    const lines = await captureItems(
      [
        { id: 'a', source: 'architecture\n' },
        { id: 'b', source: 'architecture-beta\n' },
      ],
      oracle,
      { type: 'architecture', capturers: noTokens }
    );
    expect(lines.map((line) => line.grammar)).toEqual([
      {
        v12Header: {
          of: inputHash('architecture-beta\n'),
          result: { accepted: false, error: 'No diagram type detected for architecture-beta\n' },
        },
      },
      null,
    ]);
    expect(oracle.parsed).toEqual(['architecture\n', 'architecture-beta\n', 'architecture-beta\n']);
  });

  it('captures an id two corpora share once', async () => {
    const oracle = stubOracle();
    const item = { id: 'a', source: 'pie' };
    expect(await captureItems([item, { ...item }], oracle, parseOnly)).toHaveLength(1);
    expect(oracle.parsed).toEqual(['pie']);
  });

  it('refuses an id with two sources', async () => {
    await expect(
      captureItems(
        [
          { id: 'a', source: 'pie' },
          { id: 'a', source: 'pie showData' },
        ],
        stubOracle(),
        parseOnly
      )
    ).rejects.toThrow('"a" has two sources');
  });

  it('writes a kind captured under settings as a field per setting, and passes the type', async () => {
    const lines = await captureItems([{ id: 'a', source: 'pie' }], stubOracle(), {
      type: 'pie',
      capturers: {
        tokens: (_item, _oracle, type = '') =>
          Promise.resolve(
            new Fields(null, [[{ lexer: type }, { text: 'pie\n', tokens: [['pie', 'pie']] }]])
          ),
      },
    });
    expect(lines).toEqual([
      {
        id: 'a',
        hash: inputHash('pie'),
        tokens: null,
        'tokens@lexer=pie': { text: 'pie\n', tokens: [['pie', 'pie']] },
      },
    ]);
  });

  it('captures no tokens for a generated grammar sentence', async () => {
    const tokens = () => Promise.resolve(null);
    const lines = await captureItems([{ id: 'sentence/0', source: 'pie' }], stubOracle(), {
      capturers: { parse: CAPTURERS.parse, tokens },
    });
    expect(lines[0]).not.toHaveProperty('tokens');
  });
});
