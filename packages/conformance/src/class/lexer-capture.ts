/**
 * What the class lexer gates lex beyond the capture corpus (T2 #1608): the lexer-parity gate's
 * own corpus (`lexer-parity.spec.ts`) and the grammar corpus (`grammar/grammar-lexer.spec.ts`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { corpusFromDir, REPO_ROOT } from '../corpus.ts';
import type { TokensCapture } from '../capture/tokens-sources.ts';
import type { CorpusItem } from '../types.ts';
import { classCorpus } from './grammar/corpus.ts';

/** The lexer-parity gate's corpus (`lexer-parity.spec.ts`). */
export async function classLexerCorpus(): Promise<CorpusItem[]> {
  const items: CorpusItem[] = [];
  for await (const item of corpusFromDir(join(REPO_ROOT, 'e2e/diagrams/class-diagram'), 'e2e')) {
    items.push(item);
  }
  const specs = JSON.parse(
    readFileSync(join(REPO_ROOT, 'packages/conformance/corpus/class-v12-specs.json'), 'utf8')
  ) as CorpusItem[];
  const cases = JSON.parse(
    readFileSync(join(REPO_ROOT, 'packages/conformance/corpus/class-cases.json'), 'utf8')
  ) as CorpusItem[];
  const all = [...items, ...specs, ...cases];
  return [
    ...all,
    ...all.map((item) => ({ id: `${item.id} (commented)`, source: commented(item.source) })),
  ];
}

/**
 * `src` with nine comment lines after every line of the body, or one through the middle of a
 * one-line body. v12 removed them before lexing, so tokens must match across them. Comment
 * lines right after a line ending in `%%{` are included: v12 then kept the directive as text,
 * and core's preprocess does too since #208.
 */
function commented(src: string): string {
  const head = /^---[\s\S]*?\n---[^\S\n]*\n/.exec(src)?.[0] ?? '';
  const body = src.slice(head.length);
  const lines = body.split('\n');
  if (lines.length <= 2) {
    const mid = Math.floor(body.length / 2);
    return head + body.slice(0, mid) + '\n%% cut\n' + body.slice(mid);
  }
  const comments = '\n' + '  %% c\n'.repeat(9);
  return (
    head +
    lines.reduce((out, line, i) => {
      if (i === 0) return line;
      return out + comments + line;
    }, '')
  );
}

export const tokensCapture: TokensCapture = {
  async sources() {
    return [...(await classLexerCorpus()), ...(await classCorpus())].map((i) => i.source);
  },
};
