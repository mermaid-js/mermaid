import { describe, expect, it } from 'vitest';
import { inputHash } from '../divergences.ts';
import type { Oracle } from '../oracle.ts';
import { captureItems } from './capture.ts';

/** A pie DB holding one section, `a`. */
const pieDb = {
  getSections: () => new Map([['a', 1]]),
  getShowData: () => false,
  getDiagramTitle: () => '',
  getAccTitle: () => '',
  getAccDescription: () => '',
};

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
          ? { accepted: true, diagramType: 'pie', db: pieDb }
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
      stubOracle()
    );
    expect(lines).toEqual([
      {
        id: 'a',
        hash: inputHash('nope'),
        parse: { accepted: false, error: 'No diagram type detected for nope' },
        grammar: null,
        symbols: null,
      },
      {
        id: 'b',
        hash: inputHash('pie\n"a" : 1'),
        parse: { accepted: true, diagramType: 'pie' },
        grammar: null,
        symbols: null,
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
      'architecture'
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
    // Per item: its parse, the grammar's ask (the `-beta` header) for `a`, its symbols' parse.
    expect(oracle.parsed).toEqual([
      'architecture\n',
      'architecture-beta\n',
      'architecture\n',
      'architecture-beta\n',
      'architecture-beta\n',
    ]);
  });

  it("reads what the type's symbols specs read of v12's DB", async () => {
    const lines = await captureItems(
      [
        { id: 'a', source: 'pie\n"a" : 1' },
        { id: 'b', source: 'nope' },
      ],
      stubOracle(),
      'pie'
    );
    expect(lines.map((line) => line.symbols)).toEqual([
      {
        diagramType: 'pie',
        model: { sections: [['a', 1]], accDescr: '' },
      },
      null,
    ]);
  });

  it('captures an id two corpora share once', async () => {
    const oracle = stubOracle();
    const item = { id: 'a', source: 'pie' };
    expect(await captureItems([item, { ...item }], oracle)).toHaveLength(1);
    expect(oracle.parsed).toEqual(['pie']);
  });

  it('refuses an id with two sources', async () => {
    await expect(
      captureItems(
        [
          { id: 'a', source: 'pie' },
          { id: 'a', source: 'pie showData' },
        ],
        stubOracle()
      )
    ).rejects.toThrow('"a" has two sources');
  });
});
