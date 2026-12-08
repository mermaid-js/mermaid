/**
 * What the flowchart lexer gates lex beyond the capture corpus (T2 #1608): the lexer-parity
 * gate's own corpus (`lexer-parity.spec.ts`) and the grammar corpus (`grammar-lexer.spec.ts`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { flowchartTokens, FlowTokenKind } from '@mermaid-js/diagram-flowchart';
import type { TokensCapture } from '../capture/tokens-sources.ts';
import { corpusFromDir, isEmbeddedFixture, REPO_ROOT } from '../corpus.ts';
import { escapedQuoteSource } from '../escaped-quote.ts';
import type { CorpusItem } from '../types.ts';
import { flowchartCorpus } from './grammar/corpus.ts';

/** The lexer gate's corpus: the e2e fixtures, the v12 spec strings, the cases, and a commented copy of each. */
export async function flowchartLexerCorpus(): Promise<CorpusItem[]> {
  const items: CorpusItem[] = [];
  for await (const item of corpusFromDir(join(REPO_ROOT, 'e2e/diagrams/flowchart'), 'e2e')) {
    if (!isEmbeddedFixture(item)) items.push(item);
  }
  const specs = JSON.parse(
    readFileSync(join(REPO_ROOT, 'packages/conformance/corpus/flowchart-v12-specs.json'), 'utf8')
  ) as CorpusItem[];
  const cases = JSON.parse(
    readFileSync(join(REPO_ROOT, 'packages/conformance/corpus/flowchart-cases.json'), 'utf8')
  ) as CorpusItem[];
  const all = [...items, ...specs, ...cases];
  return [
    ...all,
    ...all.map((item) => ({ id: `${item.id} (commented)`, source: commented(item.source) })),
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
  const cut = Math.floor(body.length / 2);
  const split = body.slice(0, cut) + '\n%% cut\n' + body.slice(cut);
  return head + (lines.length > 2 ? lines.join('\n' + '  %% c\n'.repeat(9)) : split);
}

/** `source` with the escaped quotes of its quoted shape-data values written `'`. */
export const flowchartEscapedQuoteSource = (source: string): string =>
  escapedQuoteSource(source, flowchartTokens(source), FlowTokenKind.ShapeData);

export const tokensCapture: TokensCapture = {
  async sources() {
    const sources = [...(await flowchartLexerCorpus()), ...(await flowchartCorpus())].map(
      (i) => i.source
    );
    return [...sources, ...sources.map(flowchartEscapedQuoteSource)];
  },
};
