import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { formatCapture } from './capture/format.ts';
import type { CaptureLine } from './capture/format.ts';
import { inputHash } from './divergences.ts';
import { captureGrammar, grammarV12, sentenceItem } from './grammar-capture.ts';
import type { V12Asks } from './grammar-capture.ts';
import { v12Differs } from './grammar-sentences.ts';
import type { Oracle } from './oracle.ts';

/** A stand-in for v12: accepts the texts that start with `pie`. */
const oracle: Oracle = {
  version: '12.2.0',
  detect: () => 'pie',
  parse: (text) =>
    Promise.resolve(
      text.startsWith('pie')
        ? { accepted: true, diagramType: 'pie', db: {} }
        : { accepted: false, error: `Parse error on ${text}` }
    ),
};

/** Asks of a made-up type: a header v12 reads, and a count beside the verdict. */
const asks: V12Asks = {
  header: { text: (source) => source.replace(/^PIE/, 'pie') },
  length: { ask: (text) => Promise.resolve(text.length) },
  odd: { text: (source) => (source.length % 2 === 1 ? source : undefined) },
};

const dir = mkdtempSync(join(tmpdir(), 'grammar-captured-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const accepted = sentenceItem('pie "a" : 1');
const header = { id: 'e2e/header.mmd', source: 'PIE "a" : 1' };

async function writeCapture(items: { id: string; source: string }[]): Promise<void> {
  const lines: CaptureLine[] = [];
  for (const item of items) {
    const parse = await oracle.parse(item.source);
    lines.push({
      id: item.id,
      hash: inputHash(item.source),
      parse: parse.accepted
        ? { accepted: true, diagramType: parse.diagramType }
        : { accepted: false, error: parse.error },
      grammar: await captureGrammar(item, oracle, asks),
    });
  }
  writeFileSync(join(dir, 'pie.jsonl'), formatCapture(lines));
}

describe('the grammar capture', () => {
  it('keys a generated sentence by its own hash', () => {
    expect(sentenceItem('pie')).toEqual({
      id: `sentence/${inputHash('pie').slice('sha256:'.length)}`,
      source: 'pie',
    });
  });

  it('stores what v12 is asked beyond its parse, and nothing it already holds', async () => {
    expect(await captureGrammar(accepted, oracle, asks)).toEqual({ length: 11 });
    expect(await captureGrammar(header, oracle, asks)).toEqual({
      header: { of: inputHash('pie "a" : 1'), result: { accepted: true, diagramType: 'pie' } },
      length: 11,
    });
    expect(await captureGrammar(sentenceItem('pie'), oracle, {})).toBeNull();
  });

  it("reads v12's verdicts back, on the source and on derived texts", async () => {
    await writeCapture([accepted, header]);
    const v12 = grammarV12('pie', asks, { dir });
    expect(v12.sentence('pie "a" : 1')).toEqual({ accepted: true, diagramType: 'pie' });
    expect(v12.parse(header)).toEqual({ accepted: false, error: 'Parse error on PIE "a" : 1' });
    expect(v12.ask(header, 'header')).toEqual({ accepted: true, diagramType: 'pie' });
    // A derived text equal to the source is the source's parse.
    expect(v12.ask(accepted, 'header')).toEqual({ accepted: true, diagramType: 'pie' });
    expect(v12.ask(header, 'length')).toBe(11);
  });

  it('fails as stale on a sentence the capture lacks, and names the command', async () => {
    await writeCapture([accepted]);
    expect(() => grammarV12('pie', asks, { dir }).sentence('pie "b" : 2')).toThrow(
      /no line for "sentence\/[0-9a-f]{16}".*pnpm capture:v12 pie/
    );
  });

  it('fails as stale when a derived text changed since it was captured', async () => {
    await writeCapture([header]);
    const changed: V12Asks = { ...asks, header: { text: (s) => s.replace(/^PIE/, 'pie ') } };
    expect(() => grammarV12('pie', changed, { dir }).ask(header, 'header')).toThrow(
      /"e2e\/header\.mmd": "header" was captured of another text.*pnpm capture:v12 pie/
    );
  });

  it('fails as stale on an ask the line was captured without', async () => {
    await writeCapture([header]);
    const more: V12Asks = { ...asks, more: { ask: () => Promise.resolve(1) } };
    expect(() => grammarV12('pie', more, { dir }).ask(header, 'more')).toThrow(
      /"e2e\/header\.mmd" has no "more" in its grammar capture.*pnpm capture:v12 pie/
    );
  });

  it('refuses an ask that does not apply to the source', async () => {
    await writeCapture([sentenceItem('pie "ab" : 1')]);
    expect(() => grammarV12('pie', asks, { dir }).ask(sentenceItem('pie "ab" : 1'), 'odd')).toThrow(
      /"odd" does not apply/
    );
  });

  it("reports a captured verdict that disagrees with the grammar's", async () => {
    await writeCapture([accepted, sentenceItem('nope')]);
    const v12 = grammarV12('pie', asks, { dir });
    const differs = v12Differs(
      (text) => v12.sentence(text),
      (r) => r.accepted
    );
    expect(await differs('pie "a" : 1', true)).toBeUndefined();
    expect(await differs('nope', true)).toBe('grammar accepts, mermaid@12 rejects');
  });
});
