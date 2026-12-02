import { describe, expect, it } from 'vitest';
import { flowchartCorpus } from '../flowchart/grammar/corpus.ts';
import { flowchartLexerCorpus } from '../flowchart/lexer-capture.ts';
import { pieGateCorpus } from '../pie/corpus.ts';
import { CAPTURE_TYPES, captureCorpus } from './sources.ts';

describe('the items a capture holds', () => {
  it('names every type with a parity suite', () => {
    expect(CAPTURE_TYPES).toContain('pie');
    expect(CAPTURE_TYPES).toContain('treeView');
    expect(CAPTURE_TYPES.length).toBeGreaterThanOrEqual(32);
  });

  it("holds a type's parity corpus and its lexer gate corpus", async () => {
    const ids = new Set((await captureCorpus('pie')).map((item) => item.id));
    expect(ids).toContain('e2e/diagrams/pie/nightly-check/comment-before-frontmatter.mmd');
    for (const item of await pieGateCorpus()) expect(ids).toContain(item.id);
  }, 60_000);

  it("holds the sentences a type's grammar spec generates, each by its own hash", async () => {
    const ids = (await captureCorpus('pie')).map((item) => item.id);
    expect(ids.filter((id) => /^sentence\/[0-9a-f]{16}$/.test(id)).length).toBeGreaterThan(1000);
  });

  it('holds the grammar differential corpus where the parity corpus does not', async () => {
    const ids = new Set((await captureCorpus('flowchart')).map((item) => item.id));
    for (const item of await flowchartCorpus()) expect(ids).toContain(item.id);
    // Builds a type's whole corpus: seconds, more under a full run.
  }, 60_000);

  it('holds every text a lexer gate lexes, the copies its lexer-capture.ts lists by their text', async () => {
    const items = await captureCorpus('flowchart');
    const texts = new Set(items.map((item) => item.source));
    for (const item of await flowchartLexerCorpus()) expect(texts).toContain(item.source);
    // A copy no other source holds is captured under its source id.
    expect(items.some((item) => item.id.startsWith('source/'))).toBe(true);
  }, 60_000);

  it('holds no gate corpus for a type with none', async () => {
    const ids = (await captureCorpus('flowchart'))
      .map((item) => item.id)
      .filter((id) => !id.startsWith('sentence/'));
    expect(ids.length).toBeGreaterThan(500);
    expect(ids.every((id) => !id.endsWith('(CRLF)'))).toBe(true);
  }, 60_000);

  it('holds the inputs of the mermaid-ascii goldens, by their folder', async () => {
    // `ascii-fixtures.spec.ts` (flowchart) and `ascii/er-goldens.spec.ts` (ER) compare v12's
    // verdict on each golden's `input.mmd` (#1612).
    const flowchart = (await captureCorpus('flowchart')).filter((i) => i.id.startsWith('ascii/'));
    expect(flowchart).toHaveLength(142);
    expect(flowchart.map((i) => i.id)).toContain('ascii/multibyte/greek_node_and_edge_labels');
    const er = (await captureCorpus('er')).filter((i) => i.id.startsWith('ascii/'));
    expect(er).toHaveLength(83);
    expect(er.map((i) => i.id)).toContain('ascii/er-ascii/self_relationship');
  }, 60_000);

  it('refuses a type it does not know', async () => {
    await expect(captureCorpus('pi')).rejects.toThrow(/no capture for "pi".*pie/);
  });
});
