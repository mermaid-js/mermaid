/**
 * What the `tokens` capture (T2 #1608, `capture/tokens-sources.ts`) holds for cynefin beyond its
 * lexer's plain stream: the raw strings of v12's `cynefin.integration.spec.ts`, lexed as given
 * (`tokens@input=raw`), which the lexer-parity spec compares with v13's verbatim tokens.
 */
import type { TokensCapture } from '../capture/tokens-sources.ts';
import { commented } from '../sequence/corpus.ts';
import type { CorpusItem } from '../types.ts';
import { cynefinCorpus } from './corpus.ts';

/** The raw strings of `cynefin.integration.spec.ts`, as harvested. */
export async function cynefinRawStrings(): Promise<CorpusItem[]> {
  return (await cynefinCorpus()).filter((item) =>
    item.id.startsWith('v12-specs/cynefin.integration.spec.ts#')
  );
}

/** The raw strings, and a CRLF and a commented copy of each. */
export async function cynefinRawItems(): Promise<CorpusItem[]> {
  const raw = await cynefinRawStrings();
  return [
    ...raw,
    ...raw.map((item) => ({
      id: `${item.id} (CRLF)`,
      source: item.source.replaceAll('\n', '\r\n'),
    })),
    ...raw.map((item) => ({ id: `${item.id} (commented)`, source: commented(item.source) })),
  ];
}

export const tokensCapture: TokensCapture = {
  raw: async () => (await cynefinRawItems()).map((item) => item.source),
};
