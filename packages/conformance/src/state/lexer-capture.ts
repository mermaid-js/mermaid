/**
 * What the state lexer gates lex beyond the capture corpus (T2 #1608): the lexer-parity gate's
 * own corpus (`lexer-parity.spec.ts`) and the grammar corpus (`grammar/grammar-lexer.spec.ts`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { corpusFromDir, isEmbeddedFixture, REPO_ROOT } from '../corpus.ts';
import type { TokensCapture } from '../capture/tokens-sources.ts';
import type { CorpusItem } from '../types.ts';
import { stateCorpus } from './grammar/corpus.ts';

/** The lexer-parity gate's corpus (`lexer-parity.spec.ts`). */
export async function stateLexerCorpus(): Promise<CorpusItem[]> {
  const items: CorpusItem[] = [];
  for (const dir of ['state-diagram', 'state-diagram-v2']) {
    for await (const item of corpusFromDir(join(REPO_ROOT, 'e2e/diagrams', dir), dir)) {
      // Embedded-diagram fixtures (ADR-15): v12 rejects them.
      if (!isEmbeddedFixture(item)) items.push(item);
    }
  }
  const specs = JSON.parse(
    readFileSync(join(REPO_ROOT, 'packages/conformance/corpus/state-v12-specs.json'), 'utf8')
  ) as CorpusItem[];
  const cases = JSON.parse(
    readFileSync(join(REPO_ROOT, 'packages/conformance/corpus/state-cases.json'), 'utf8')
  ) as CorpusItem[];
  const all = [...items, ...specs, ...cases];
  return [
    ...all,
    ...all.map((item) => ({ id: `${item.id} (commented)`, source: commented(item.source) })),
  ];
}

/**
 * `src` with three comment lines after every line of the body, or one through the middle of a
 * one-line body. v12 removed them before lexing, so tokens must match across them.
 */
function commented(src: string): string {
  const head = /^---[\s\S]*?\n---[^\S\n]*\n/.exec(src)?.[0] ?? '';
  const body = src.slice(head.length);
  const lines = body.split('\n');
  const half = Math.floor(body.length / 2);
  const split = body.slice(0, half) + '\n%% cut\n' + body.slice(half);
  return head + (lines.length > 2 ? lines.join('\n' + '  %% c\n'.repeat(3)) : split);
}

export const tokensCapture: TokensCapture = {
  async sources() {
    return [...(await stateLexerCorpus()), ...(await stateCorpus())].map((i) => i.source);
  },
};
