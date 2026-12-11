/**
 * The info corpora: the e2e fixtures (and the one `info` fixture under `state-diagram-v2`), the
 * harvested v12 spec strings, and the gate's set, which adds the cases in
 * `corpus/info-cases.json` (header and `showInfo` placement, statements, hidden tokens, line
 * ends and separators, unclosed directives) and a CRLF and a commented copy of every source.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { corpusJson, fixturesAndSpecs, REPO_ROOT } from '../corpus.ts';
import { commented } from '../sequence/corpus.ts';
import type { CorpusItem } from '../types.ts';

/** The fixture of another folder that is an info diagram (`FIXTURE_TYPE_EXCEPTIONS`). */
const ELSEWHERE = 'e2e/diagrams/state-diagram-v2/nightly-check/v2-should-render-a-simple-info.mmd';

/**
 * Cases whose id starts with this have an unclosed `%%{` directive. v12's directive regex
 * removed one with the word after its name, or with every line after it, and core's preprocess
 * gives it the same span with an `UNCLOSED_DIRECTIVE` warning (D884), so the gates compare
 * these like any other source. Only the sentence model leaves them out (`grammar/capture.ts`).
 */
export const UNCLOSED_DIRECTIVE = 'unclosed directive ';

/** The info corpus: the e2e fixtures and the harvested v12 spec strings. */
export const infoCorpus = (): Promise<CorpusItem[]> =>
  fixturesAndSpecs('info', {
    extra: [{ id: ELSEWHERE, source: readFileSync(join(REPO_ROOT, ELSEWHERE), 'utf8') }],
  });

/** The corpus, the cases, and a CRLF and a commented copy of each. */
export async function infoGateCorpus(): Promise<CorpusItem[]> {
  const all = [...(await infoCorpus()), ...corpusJson('info-cases.json')];
  return [
    ...all,
    ...all.map((item) => ({
      id: `${item.id} (CRLF)`,
      source: item.source.replaceAll('\n', '\r\n'),
    })),
    ...all.map((item) => ({ id: `${item.id} (commented)`, source: commented(item.source) })),
  ];
}
