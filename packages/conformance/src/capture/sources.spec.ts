import { describe, expect, it } from 'vitest';
import { flowchartCorpus } from '../flowchart/grammar/corpus.ts';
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
  });

  it("holds the sentences a type's grammar spec generates, each by its own hash", async () => {
    const ids = (await captureCorpus('pie')).map((item) => item.id);
    expect(ids.filter((id) => /^sentence\/[0-9a-f]{16}$/.test(id)).length).toBeGreaterThan(1000);
  });

  it('holds the grammar differential corpus where the parity corpus does not', async () => {
    const ids = new Set((await captureCorpus('flowchart')).map((item) => item.id));
    for (const item of await flowchartCorpus()) expect(ids).toContain(item.id);
  });

  it('holds no gate corpus for a type with none', async () => {
    const ids = (await captureCorpus('flowchart'))
      .map((item) => item.id)
      .filter((id) => !id.startsWith('sentence/'));
    expect(ids.length).toBeGreaterThan(500);
    expect(ids.every((id) => !id.endsWith('(CRLF)'))).toBe(true);
  });

  it('refuses a type it does not know', async () => {
    await expect(captureCorpus('pi')).rejects.toThrow(/no capture for "pi".*pie/);
  });
});
