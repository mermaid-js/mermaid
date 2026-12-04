import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { inputHash } from '../divergences.ts';
import {
  definedSetting,
  formatCapture,
  settingField,
  shareTokens,
  sourceId,
  tokensDigest,
} from './format.ts';
import type { CaptureLine } from './format.ts';
import { capturedJisonLexer, capturedLangiumLexer } from './lexers.ts';
import { loadCapture } from './reader.ts';

const dir = mkdtempSync(join(tmpdir(), 'captured-tokens-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const line = (id: string, source: string, fields: Record<string, unknown>): CaptureLine =>
  ({ id, hash: inputHash(source), ...fields }) as CaptureLine;

const flow = 'flowchart LR\nA';
/** A rule set as the capture keys it: its name and a hash of its definition. */
const D431 = { setting: definedSetting({ rules: 'D431' }, 'D431'), rules: {} };
const other = 'pie';
writeFileSync(
  join(dir, 'flowchart.jsonl'),
  formatCapture([
    line('e2e/a.mmd', flow, {
      parse: { accepted: true, diagramType: 'flowchart-v2' },
      tokens: {
        text: 'flowchart LR\nA\n',
        tokens: [
          ['GRAPH', 'flowchart'],
          ['NEWLINE', '\n'],
          ['NODE_STRING', 'A'],
          ['NEWLINE', '\n'],
          ['EOF', ''],
        ],
        clip: 3,
      },
      [settingField('tokens', D431.setting)]: {
        text: 'flowchart LR\nA\n',
        tokens: [['LINK_ID', 'A\n']],
        clip: 0,
      },
    }),
    line('source/0', other, { parse: { accepted: true, diagramType: 'pie' }, tokens: null }),
  ])
);

const pie = 'pie\n"a": 1';
const raw = 'complex';
writeFileSync(
  join(dir, 'pie.jsonl'),
  formatCapture([
    line('e2e/pie.mmd', pie, {
      parse: { accepted: false, error: 'boom' },
      tokens: {
        text: 'pie\n"a": 1\n',
        tokens: [
          ['pie', 'pie'],
          ['STRING', '"a"'],
        ],
        hidden: [['NEWLINE', '\n']],
        clipHidden: 0,
        errorAt: 9,
      },
    }),
    line('source/1', raw, {
      parse: { accepted: false, error: 'none' },
      tokens: null,
      [settingField('tokens', { input: 'raw' })]: {
        text: raw,
        tokens: [['COMPLEX', 'complex']],
        hidden: [],
      },
    }),
  ])
);

describe("the captured jison lexer: v12's tokens read from the capture", () => {
  const lexer = capturedJisonLexer('flowchart', { dir });

  it('gives the text v12 lexed, and the stream with the appended line break taken off', async () => {
    expect(await lexer.lexedText(flow)).toBe('flowchart LR\nA\n');
    expect((await lexer.tokens(flow))?.slice(2)).toEqual([
      ['NODE_STRING', 'A'],
      ['NEWLINE', ''],
      ['EOF', ''],
    ]);
  });

  it('keeps the appended line break when asked to', async () => {
    expect((await lexer.tokens(flow, { keepAppendedNewline: true }))?.at(-2)).toEqual([
      'NEWLINE',
      '\n',
    ]);
  });

  it('reads the stream of replaced rules from their own field', async () => {
    expect(await lexer.tokens(flow, { rules: D431 })).toEqual([['LINK_ID', 'A']]);
    const d432 = { setting: definedSetting({ rules: 'D432' }, 'D432'), rules: {} };
    expect(() => lexer.tokens(flow, { rules: d432 })).toThrow(
      /has no "tokens@def=[0-9a-f]{8};rules=D432".*pnpm capture:v12 flowchart/
    );
  });

  it('fails as stale, naming the command, when the rules were captured with another definition', () => {
    const changed = { setting: definedSetting({ rules: 'D431' }, 'changed'), rules: {} };
    expect(() => lexer.tokens(flow, { rules: changed })).toThrow(
      /has no "tokens@def=[0-9a-f]{8};rules=D431".*pnpm capture:v12 flowchart/
    );
  });

  it('gives undefined for a source v12 never lexed as the type', async () => {
    expect(await lexer.tokens(other)).toBeUndefined();
    expect(await lexer.lexedText(other)).toBeUndefined();
  });

  it('fails on a source the capture lacks, and names the command', () => {
    expect(() => lexer.tokens('flowchart TD\nB')).toThrow(
      /no line for the source sha256:[0-9a-f]{16}.*pnpm capture:v12 flowchart/
    );
  });

  it('fails on a changed token: the stream is the one captured', async () => {
    expect(await lexer.tokens(flow)).not.toContainEqual(['NODE_STRING', 'B']);
  });
});

describe("the captured Langium lexer: v12's Chevrotain tokens read from the capture", () => {
  const lexer = capturedLangiumLexer('pie', { dir });

  it("gives the text, the clipped streams and the first error, with v12's verdict", async () => {
    expect(await lexer.input(pie)).toBe('pie\n"a": 1\n');
    expect(await lexer.lex(pie)).toEqual({
      input: 'pie\n"a": 1\n',
      tokens: [
        ['pie', 'pie'],
        ['STRING', '"a"'],
      ],
      hidden: [['NEWLINE', '']],
      errorAt: 9,
    });
    expect(await lexer.trace(pie)).toEqual({
      parsed: 'pie\n"a": 1\n',
      lexed: 'pie\n"a": 1\n',
      error: 'boom',
    });
  });

  it('lexes a text v12 lexed, or a source captured as given, without clipping', () => {
    expect(lexer.lexText('pie\n"a": 1\n').hidden).toEqual([['NEWLINE', '\n']]);
    expect(lexer.lexText(raw)).toEqual({
      input: raw,
      tokens: [['COMPLEX', 'complex']],
      hidden: [],
    });
    expect(() => lexer.lexText('pie\n')).toThrow(
      /no captured lex of the text.*pnpm capture:v12 pie/
    );
  });

  it('gives undefined for a source v12 never lexed as the type', async () => {
    expect(await lexer.lex(raw)).toBeUndefined();
    expect(await lexer.trace(raw)).toEqual({ error: 'none' });
  });
});

describe('streams written once, and sources told apart by their code units', () => {
  const base = 'sequenceDiagram\nA->>B: x';
  const crlf = 'sequenceDiagram\r\nA->>B: x';
  const lone = ['sequenceDiagram\n\ud83dx', 'sequenceDiagram\n\udc00x'] as const;
  const stream = { text: 'sequenceDiagram\nA->>B: x\n', tokens: [['SD', 'sequenceDiagram']] };
  writeFileSync(
    join(dir, 'sequence.jsonl'),
    formatCapture(
      shareTokens([
        line('e2e/s.mmd', base, { tokens: stream }),
        line('e2e/s.mmd (CRLF)', crlf, { tokens: stream }),
        line(sourceId(lone[0]), lone[0], { tokens: { text: 'a', tokens: [['A', 'a']] } }),
        line(sourceId(lone[1]), lone[1], { tokens: { text: 'b', tokens: [['B', 'b']] } }),
      ])
    )
  );
  const lexer = capturedJisonLexer('sequence', { dir });

  it('writes a repeated stream as a reference to the line that holds it, and reads through it', async () => {
    const crlfLine = loadCapture('sequence', { dir }).lines.find(
      (l) => l.id === 'e2e/s.mmd (CRLF)'
    );
    expect(crlfLine?.tokens).toEqual({ same: 'e2e/s.mmd' });
    expect(await lexer.tokens(crlf)).toEqual([['SD', 'sequenceDiagram']]);
  });

  it('finds each of two sources that inputHash cannot tell apart', async () => {
    expect(inputHash(lone[0])).toBe(inputHash(lone[1]));
    expect(sourceId(lone[0])).not.toBe(sourceId(lone[1]));
    expect(await lexer.tokens(lone[0])).toEqual([['A', 'a']]);
    expect(await lexer.tokens(lone[1])).toEqual([['B', 'b']]);
  });
});

describe('a stream too large to keep, kept as its digest', () => {
  const big = 'journey\ntitle a\u0000b';
  const stream: [string, string][] = [
    ['journey', 'journey'],
    ['NEWLINE', '\n'],
    ['title', 'title a\u0000b'],
    ['EOF', ''],
  ];
  writeFileSync(
    join(dir, 'journey.jsonl'),
    formatCapture([
      line('code units: after keyword', big, {
        tokens: { digest: tokensDigest(stream), count: 4, last: ['EOF', ''] },
      }),
    ])
  );
  const lexer = capturedJisonLexer('journey', { dir });

  it('gives the digest, its length and last token, and no stream', () => {
    expect(lexer.hashedTokens(big)).toEqual({
      digest: tokensDigest(stream),
      count: 4,
      last: ['EOF', ''],
    });
    expect(() => lexer.tokens(big)).toThrow(/as a digest: read it with hashedTokens/);
  });

  it("accepts v12's stream, and fails on a changed token, naming the digest and the command", () => {
    expect(lexer.hashMismatch(big, stream)).toBeUndefined();
    const changed = stream.map(([n, i]): [string, string] => [n, n === 'title' ? 'title ab' : i]);
    expect(lexer.hashMismatch(big, changed)).toMatch(
      /differs from the captured digest sha256:[0-9a-f]{64} \(4 tokens\).*pnpm capture:v12 journey/
    );
  });
});
