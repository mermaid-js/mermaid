import { describe, expect, it } from 'vitest';
import { inputHash } from '../divergences.ts';
import type { Oracle } from '../oracle.ts';
import { appliesTo, CAPTURERS, captureItems } from './capture.ts';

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
      stubOracle()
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
    expect(oracle.parsed).toEqual(['architecture\n', 'architecture-beta\n', 'architecture-beta\n']);
  });

  it('captures the one-off kinds only on the lines their specs read (#1618)', async () => {
    const oracle: Oracle = {
      ...stubOracle(),
      parseApi: (text) =>
        Promise.resolve(
          text.includes('dark')
            ? { accepted: true, config: { theme: 'dark', fontSize: 16 } }
            : { accepted: false }
        ),
      markdownToLines: (markdown) =>
        Promise.resolve([[{ content: markdown, type: 'strong' as const }]]),
    };
    const lines = await captureItems(
      [
        { id: 'detection/1', source: 'pie\n  x\n' },
        { id: 'detection/2', source: 'nope' },
        { id: 'preprocess/1', source: '%%{init: {"theme": "dark"}}%%\npie\n' },
        { id: 'preprocess/2', source: 'nope' },
        { id: 'e2e/diagrams/pie/a.mmd', source: 'pie\n"a" : 1' },
      ],
      oracle,
      'pie'
    );
    expect(
      lines.map(({ id, detect, preprocess, labels }) => ({ id, detect, preprocess, labels }))
    ).toEqual([
      { id: 'detection/1', detect: 'pie' },
      { id: 'detection/2', detect: null },
      { id: 'e2e/diagrams/pie/a.mmd' },
      { id: 'preprocess/1', preprocess: { accepted: true, theme: 'dark' } },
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
    expect(items.map(({ id }) => appliesTo('labels', id, 'flowchart'))).toEqual([
      true,
      true,
      false,
    ]);
    expect(appliesTo('labels', items[0]!.id, 'pie')).toBe(false);
    const labels = [];
    for (const item of items.slice(0, 2))
      labels.push(await CAPTURERS.labels(item, oracle, 'flowchart'));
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
