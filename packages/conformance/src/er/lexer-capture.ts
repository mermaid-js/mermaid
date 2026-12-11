/**
 * What the er lexer gates lex beyond the capture corpus (T2 #1608): the lexer-parity gate's
 * own corpus (`lexer-parity.spec.ts`) and the grammar corpus (`grammar/grammar-lexer.spec.ts`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { corpusFromDir, REPO_ROOT } from '../corpus.ts';
import type { TokensCapture } from '../capture/tokens-sources.ts';
import type { CapturedToken } from '../capture/format.ts';
import { LEXICAL_ERROR } from '../jison/oracle.ts';
import { v12TokenText } from '../v12-entities.ts';
import type { CorpusItem } from '../types.ts';
import { erCorpus } from './grammar/corpus.ts';

/**
 * Every UTF-16 code unit in each character-class position: in the initial state, at the start
 * and in the middle of a block word, and (ASCII, one source each, as jison stops at the first
 * error) after `style`. `{`, `}`, `"` and the backtick are left out: they open or close states
 * and would swallow the rest; the corpus covers them.
 */
/** The first code unit past ASCII. */
const NON_ASCII = 0x80;

function everyCodeUnit(): CorpusItem[] {
  const units: string[] = [];
  for (let c = 0; c < 0x10000; c++) {
    const ch = String.fromCharCode(c);
    if (!'{}"`'.includes(ch)) units.push(ch);
  }
  const style = units
    .filter((ch) => ch.charCodeAt(0) < NON_ASCII)
    .map((ch, k) => ({
      id: `code units: style ${k}`,
      source: `erDiagram\nstyle A ${ch}x:#f00\nB`,
    }));
  return [
    { id: 'code units: initial', source: 'erDiagram\n' + units.map((ch) => `a${ch}b`).join('\n') },
    { id: 'code units: block start', source: 'erDiagram\nA {\n' + units.join('x\n') + '\n}' },
    {
      id: 'code units: block word',
      source: 'erDiagram\nA {\n' + units.map((ch) => `x${ch}y`).join('\n') + '\n}',
    },
    ...style,
  ];
}

/** The lexer-parity gate's corpus (`lexer-parity.spec.ts`). */
export async function erLexerCorpus(): Promise<CorpusItem[]> {
  const items: CorpusItem[] = [];
  for await (const item of corpusFromDir(join(REPO_ROOT, 'e2e/diagrams/er-diagram'), 'e2e')) {
    items.push(item);
  }
  const specs = JSON.parse(
    readFileSync(join(REPO_ROOT, 'packages/conformance/corpus/er-v12-specs.json'), 'utf8')
  ) as CorpusItem[];
  const cases = JSON.parse(
    readFileSync(join(REPO_ROOT, 'packages/conformance/corpus/er-cases.json'), 'utf8')
  ) as CorpusItem[];
  const all = [...items, ...specs, ...cases];
  return [
    ...all,
    ...all.map((item) => ({ id: `${item.id} (commented)`, source: commented(item.source) })),
    ...all.map((item) => ({
      id: `${item.id} (CRLF)`,
      source: item.source.replaceAll('\n', '\r\n'),
    })),
    ...everyCodeUnit(),
  ];
}

/**
 * `src` with nine comment lines after every line of the body, or one through the middle of a
 * one-line body. v12 removed them before lexing, so tokens must match across them.
 */
function commented(src: string): string {
  const head = /^---[\s\S]*?\n---[^\S\n]*\n/.exec(src)?.[0] ?? '';
  const body = src.slice(head.length);
  const lines = body.split('\n');
  const mid = Math.floor(body.length / 2);
  const split = body.slice(0, mid) + '\n%% cut\n' + body.slice(mid);
  return head + (lines.length > 2 ? lines.join('\n' + '  %% c\n'.repeat(9)) : split);
}

/** A stream up to its first `INVALID`, which ends it with an empty image. */
export function cut(tokens: CapturedToken[]): CapturedToken[] {
  const i = tokens.findIndex(([n]) => n === 'INVALID');
  return i < 0 ? tokens : [...tokens.slice(0, i), ['INVALID', '']];
}

/**
 * v12's stream as the lexer-parity gate compares it with v13's: the appended `\n` kept, a
 * lexical error named `INVALID` and the stream cut there, entity placeholders decoded.
 */
export const erV12Form = (kept: readonly CapturedToken[]): CapturedToken[] =>
  cut(kept.map(([n, i]): CapturedToken => [n === LEXICAL_ERROR ? 'INVALID' : n, v12TokenText(i)]));

export const tokensCapture: TokensCapture = {
  compareForm: (kept) => erV12Form(kept),
  async sources() {
    return [...(await erLexerCorpus()), ...(await erCorpus())].map((i) => i.source);
  },
};
