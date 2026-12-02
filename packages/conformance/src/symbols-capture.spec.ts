import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { formatCapture } from './capture/format.ts';
import type { CaptureLine } from './capture/format.ts';
import { inputHash } from './divergences.ts';
import type { Oracle } from './oracle.ts';
import { captureSymbols, jsonDigest, readElsewhere, symbolsV12 } from './symbols-capture.ts';
import type { SymbolsCapture } from './symbols-capture.ts';
import type { CorpusItem } from './types.ts';

/**
 * A stand-in for v12: reads `pie` texts as pie and `bar` texts as bar, each word after the
 * header a name in its DB, and rejects the rest. The site config is recorded.
 */
function stubOracle(): Oracle & { configs: unknown[] } {
  const configs: unknown[] = [];
  return {
    version: '12.2.0',
    configs,
    detect: () => undefined,
    parse: (text, config) => {
      configs.push(config);
      const [header, ...names] = text.split(' ');
      return Promise.resolve(
        header === 'pie' || header === 'bar'
          ? { accepted: true, diagramType: header, db: { names: () => names } }
          : { accepted: false, error: `Parse error on ${text}` }
      );
    },
  };
}

const names = (db: unknown) => (db as { names(): string[] }).names();

/** A made-up type whose spec renames each name to `Z` and reads back how many names v12 has. */
const pie: SymbolsCapture<string[], number> = {
  types: ['pie'],
  config: (source) => ({ long: source.length > 9 }),
  read: names,
  readBack: (db) => names(db).length,
  async check(v12) {
    for (const item of items) {
      const read = await v12.read(item);
      for (const name of read?.model ?? [])
        await v12.readBack(item, item.source.replace(name, 'Z'));
    }
  },
};

const ab = { id: 'ab', source: 'pie a b' };
const bar = { id: 'bar', source: 'bar a' };
const nope = { id: 'nope', source: 'nope a' };
const items: CorpusItem[] = [ab, bar, nope];

describe('captureSymbols', () => {
  it("holds what the type's symbols spec reads of v12's DB, with its config", async () => {
    const oracle = stubOracle();
    const got = await captureSymbols(ab, oracle, { ...pie, check: undefined });
    expect(got).toEqual({ diagramType: 'pie', model: ['a', 'b'] });
    expect(oracle.configs).toEqual([{ long: false }]);
  });

  it('is null where v12 rejects the source or reads another type', async () => {
    const oracle = stubOracle();
    expect(await captureSymbols(nope, oracle, pie)).toBeNull();
    expect(await captureSymbols(bar, oracle, pie)).toBeNull();
  });

  it('is null for a generated sentence, which no symbols spec reads', async () => {
    const sentence = { id: `sentence/${'0'.repeat(16)}`, source: 'pie a' };
    expect(await captureSymbols(sentence, stubOracle(), pie)).toBeNull();
  });

  it("reads back the texts the spec's check derives, keyed by their hash", async () => {
    const got = await captureSymbols(ab, stubOracle(), pie);
    expect(got).toEqual({
      diagramType: 'pie',
      model: ['a', 'b'],
      readBack: { [inputHash('pie Z b')]: 2, [inputHash('pie a Z')]: 2 },
    });
  });

  it('keeps what a view of the read-back gives', async () => {
    const digested: SymbolsCapture<string[], number> = {
      ...pie,
      async check(v12) {
        await v12.readBack(ab, 'pie Z b', (count) => jsonDigest({ count }));
        await v12.readBack(ab, 'nope', (count) => jsonDigest({ count }));
      },
    };
    const got = await captureSymbols(ab, stubOracle(), digested);
    expect(got?.readBack).toEqual({
      [inputHash('pie Z b')]: jsonDigest({ count: 2 }),
      [inputHash('nope')]: null,
    });
  });

  it('runs the check once per oracle', async () => {
    let runs = 0;
    const counted = {
      ...pie,
      check: async (v12: Parameters<typeof pie.check & {}>[0]) => {
        runs++;
        await pie.check!(v12);
      },
    };
    const oracle = stubOracle();
    for (const item of items) await captureSymbols(item, oracle, counted);
    expect(runs).toBe(1);
  });
});

describe('symbolsV12', () => {
  const dir = mkdtempSync(join(tmpdir(), 'symbols-captured-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("gives the spec v12's reads from the capture, and fails stale on a text it lacks", async () => {
    const oracle = stubOracle();
    const lines: CaptureLine[] = [];
    for (const item of items)
      lines.push({
        id: item.id,
        hash: inputHash(item.source),
        symbols: await captureSymbols(item, oracle, pie),
      });
    writeFileSync(join(dir, 'pie.jsonl'), formatCapture(lines));
    const v12 = symbolsV12<string[], number>('pie', { dir });
    expect(await v12.read(ab)).toEqual({ diagramType: 'pie', model: ['a', 'b'] });
    expect(await v12.read(bar)).toBeUndefined();
    expect(await v12.readBack(ab, 'pie Z b')).toBe(2);
    await expect(v12.readBack(ab, 'pie Q b')).rejects.toThrow(
      /"ab" has no read-back of sha256:\w+ .*pnpm capture:v12 pie/
    );
    await expect(v12.read({ id: 'ab', source: 'pie a c' })).rejects.toThrow(
      /captured from another source/
    );
  });

  it('gives undefined for a read-back v12 rejects', async () => {
    const lines: CaptureLine[] = [
      {
        id: ab.id,
        hash: inputHash(ab.source),
        symbols: { diagramType: 'pie', model: [], readBack: { [inputHash('nope')]: null } },
      },
    ];
    writeFileSync(join(dir, 'pie.jsonl'), formatCapture(lines));
    expect(await symbolsV12('pie', { dir }).readBack(ab, 'nope')).toBeUndefined();
  });
});

describe('readElsewhere', () => {
  const dir = mkdtempSync(join(tmpdir(), 'symbols-elsewhere-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("lists the items of other types' captures that v12 reads as a type the specs read", () => {
    const line = (id: string, parse: CaptureLine['parse']): CaptureLine => ({
      id,
      hash: inputHash(id),
      parse,
    });
    writeFileSync(
      join(dir, 'pie.jsonl'),
      formatCapture([line('own', { accepted: true, diagramType: 'pie' })])
    );
    writeFileSync(
      join(dir, 'bar.jsonl'),
      formatCapture([
        line('bar', { accepted: true, diagramType: 'bar' }),
        line('stray', { accepted: true, diagramType: 'pie' }),
        line('rejected', { accepted: false, error: 'Parse error' }),
      ])
    );
    expect(readElsewhere('pie', pie, ['pie', 'bar'], { dir })).toEqual(['bar.jsonl: stray']);
  });
});
