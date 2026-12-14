import { describe, expect, it } from 'vitest';
import { inputHash } from '../divergences.ts';
import { pieFixtureAdapter } from '../fixtures/pie-plugin.ts';
import type { Oracle } from '../oracle.ts';
import type { CorpusItem } from '../types.ts';
import { BySetting, CAPTURERS, captureItems } from './capture.ts';
import { kindApplies } from './format.ts';
import { literalOracle, pieV12Db } from './literal-oracle.ts';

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

/** No adapter, so the `model` kind records `{}` for every item. */
const NONE = { adapters: [] };

describe('captureItems', () => {
  it("keys each item by id and input hash, with v12's verdict, sorted by id", async () => {
    const lines = await captureItems(
      [
        { id: 'b', source: 'pie\n"a" : 1' },
        { id: 'a', source: 'nope' },
      ],
      stubOracle(),
      NONE
    );
    expect(lines).toEqual([
      {
        id: 'a',
        hash: inputHash('nope'),
        parse: { accepted: false, error: 'No diagram type detected for nope' },
        grammar: null,
        symbols: null,
        model: {},
        layout: null,
      },
      {
        id: 'b',
        hash: inputHash('pie\n"a" : 1'),
        parse: { accepted: true, diagramType: 'pie' },
        grammar: null,
        symbols: null,
        model: {},
        layout: null,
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
      { type: 'architecture', adapters: [] }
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
      { type: 'pie', adapters: [] }
    );
    expect(lines.map((line) => line.symbols)).toEqual([
      {
        diagramType: 'pie',
        model: { sections: [['a', 1]], accDescr: '' },
      },
      null,
    ]);
  });

  it('captures the one-off kinds only on the lines their specs read (#1618)', async () => {
    const oracle: Oracle = {
      ...stubOracle(),
      parseApi: (text) =>
        Promise.resolve(
          text.includes('dark')
            ? { accepted: true, config: { theme: 'classic-dark', fontSize: 16 } }
            : { accepted: false }
        ),
      markdownToLines: (markdown) =>
        Promise.resolve([[{ content: markdown, type: 'strong' as const }]]),
    };
    const lines = await captureItems(
      [
        { id: 'detection/1', source: 'pie\n  x\n' },
        { id: 'detection/2', source: 'nope' },
        { id: 'preprocess/1', source: '%%{init: {"theme": "classic-dark"}}%%\npie\n' },
        { id: 'preprocess/2', source: 'nope' },
        { id: 'e2e/diagrams/pie/a.mmd', source: 'pie\n"a" : 1' },
      ],
      oracle,
      { type: 'pie', adapters: [] }
    );
    expect(
      lines.map(({ id, detect, preprocess, labels }) => ({ id, detect, preprocess, labels }))
    ).toEqual([
      { id: 'detection/1', detect: 'pie' },
      { id: 'detection/2', detect: null },
      { id: 'e2e/diagrams/pie/a.mmd' },
      { id: 'preprocess/1', preprocess: { accepted: true, theme: 'classic-dark' } },
      { id: 'preprocess/2', preprocess: { accepted: false } },
    ]);
    for (const line of lines)
      expect(
        Object.keys(line).filter((k) => ['detect', 'preprocess', 'labels'].includes(k))
      ).toHaveLength(line.id.startsWith('e2e/') ? 0 : 1);
  });

  it("captures the labels of v12's flowchart DB for the flowchart e2e fixtures (#1618)", async () => {
    const db = {
      getVertices: () =>
        new Map([
          ['A', { text: '**a**<br>ﬂ°amp¶ß b<br>c', labelType: 'markdown' }],
          ['B', { text: '', labelType: 'text' }],
        ]),
      getEdges: () => [{ text: 'e', labelType: 'text' }],
      getSubGraphs: () => [{ title: 's', labelType: 'text' }],
    };
    const markdown: string[] = [];
    const oracle: Oracle = {
      ...stubOracle(),
      parse: (text) =>
        Promise.resolve(
          text.startsWith('flowchart')
            ? { accepted: true, diagramType: 'flowchart-v2', db }
            : { accepted: false, error: 'no' }
        ),
      markdownToLines: (text) => {
        markdown.push(text);
        return Promise.resolve([[{ content: 'a', type: 'strong' as const }], []]);
      },
    };
    // Through `CAPTURERS.labels`, not `captureItems`: flowchart's grammar capturer asks v12 itself.
    const items = [
      { id: 'e2e/diagrams/flowchart/a.mmd', source: 'flowchart LR\n  A' },
      { id: 'e2e/diagrams/flowchart/b.mmd', source: 'nope' },
      { id: 'e2e/a.mmd', source: 'flowchart LR\n  A' },
    ];
    expect(items.map(({ id }) => kindApplies('labels', id, 'flowchart'))).toEqual([
      true,
      true,
      false,
    ]);
    expect(kindApplies('labels', items[0]!.id, 'pie')).toBe(false);
    const labels = [];
    for (const item of items.slice(0, 2))
      labels.push(await CAPTURERS.labels(item, oracle, { type: 'flowchart', adapters: [] }));
    expect(labels).toEqual([
      [
        {
          where: 'node A',
          text: '**a**<br>ﬂ°amp¶ß b<br>c',
          markdown: true,
          lines: [[['a', 'strong']], []],
        },
        { where: 'edge 0', text: 'e', markdown: false },
        { where: 'subgraph 0', text: 's', markdown: false },
      ],
      [],
    ]);
    // v12's createText split the decoded text, its first <br> made <br/>.
    expect(markdown).toEqual(['**a**<br/>&amp; b<br>c']);
  });

  it('captures an id two corpora share once', async () => {
    const oracle = stubOracle();
    const item = { id: 'a', source: 'pie' };
    expect(await captureItems([item, { ...item }], oracle, NONE)).toHaveLength(1);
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
        NONE
      )
    ).rejects.toThrow('"a" has two sources');
  });
});

describe('the model kind', () => {
  const basic = { id: 'basic', source: 'pie\n"a" : 1' };
  const nan = { id: 'nan', source: 'pie\n"a" : 0' };
  const oracle = literalOracle({
    [basic.source]: { diagramType: 'pie', db: pieV12Db('T', true, [['a', 1]]) },
    [nan.source]: { diagramType: 'pie', db: pieV12Db('', false, [['a', NaN]]) },
  });

  it("records the model of each adapter that claims v12's type, by adapter id", async () => {
    const [line] = await captureItems([basic], oracle, { adapters: [pieFixtureAdapter] });
    expect(line?.model).toEqual({
      'pie-fixture': { model: { title: 'T', showData: true, sections: [['a', 1]] } },
    });
  });

  it('leaves the model out of a generated grammar sentence', async () => {
    const sentence = { id: 'sentence/0123', source: basic.source };
    const [line] = await captureItems([sentence], oracle, { adapters: [pieFixtureAdapter] });
    expect(line).toEqual({
      id: 'sentence/0123',
      hash: inputHash(basic.source),
      parse: { accepted: true, diagramType: 'pie' },
      grammar: null,
    });
  });

  it('keeps a value JSON cannot hold', async () => {
    const [line] = await captureItems([nan], oracle, { adapters: [pieFixtureAdapter] });
    expect(JSON.parse(JSON.stringify(line?.model))).toEqual({
      'pie-fixture': { model: { title: '', showData: false, sections: [['a', { $v12: 'NaN' }]] } },
    });
  });

  it('captures parse and model again under a setting, with the oracle the setting makes', async () => {
    const [line] = await captureItems([basic], oracle, {
      adapters: [pieFixtureAdapter],
      settings: [
        {
          of: (item) => (item.id === 'basic' ? { title: 'none' } : undefined),
          oracle: () =>
            Promise.resolve(literalOracle({ [basic.source]: { error: 'Parse error' } })),
        },
      ],
    });
    expect(line?.['parse@title=none']).toEqual({ accepted: false, error: 'Parse error' });
    expect(line?.['model@title=none']).toEqual({});
  });

  it('leaves the model out under a setting too where the line holds none (#1618)', async () => {
    const detection = { id: 'detection/0123', source: basic.source };
    const [line] = await captureItems([detection], oracle, {
      adapters: [pieFixtureAdapter],
      settings: [
        {
          of: () => ({ title: 'none' }),
          oracle: () =>
            Promise.resolve(literalOracle({ [basic.source]: { error: 'Parse error' } })),
        },
      ],
    });
    expect(line?.model).toBeUndefined();
    expect(line?.['parse@title=none']).toEqual({ accepted: false, error: 'Parse error' });
    expect(line && 'model@title=none' in line).toBe(false);
  });
});

describe('the tokens kind', () => {
  const lexed = { text: 'pie\n', tokens: [['pie', 'pie']] as [string, string][] };
  const tokens = (_item: CorpusItem, type: string) =>
    Promise.resolve(new BySetting(null, [[{ lexer: type }, lexed]]));

  it('writes a field per setting, and hands the capturer the type', async () => {
    const [line] = await captureItems([{ id: 'a', source: 'pie' }], stubOracle(), {
      type: 'pie',
      adapters: [],
      tokens,
    });
    expect(line?.tokens).toBeNull();
    expect(line?.['tokens@lexer=pie']).toEqual(lexed);
  });

  it('captures no tokens for a generated grammar sentence, nor without a lexer capturer', async () => {
    const [sentence] = await captureItems([{ id: 'sentence/0', source: 'pie' }], stubOracle(), {
      type: 'pie',
      adapters: [],
      tokens,
    });
    expect(Object.keys(sentence ?? {}).some((k) => k.startsWith('tokens'))).toBe(false);
    const [plain] = await captureItems([{ id: 'a', source: 'pie' }], stubOracle(), NONE);
    expect(plain).not.toHaveProperty('tokens');
  });
});
