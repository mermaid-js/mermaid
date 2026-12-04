import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadCapture } from '../capture/reader.ts';
import { loadDivergences } from '../divergences.ts';
import { DIVERGENCES_DIR } from '../registry.ts';
import { runParity } from '../runner.ts';
import type { CorpusItem } from '../types.ts';
import { cynefinGateCorpus } from './corpus.ts';
import { cynefinAdapter } from './v13.ts';

/** v12's answers, as captured (D863). */
const capture = loadCapture('cynefin');

/**
 * Oracle parity for cynefin (R-COMPAT-2…4, #465) over the lexer gate's whole set: the e2e
 * fixtures and harvested v12 strings (also in the main parity run), the quirk and recovery
 * cases (`corpus/cynefin-cases.json`, with the line-separator cases), each also with CRLF line
 * breaks and with comment lines added. Accept/reject and the normalised model (`v12.ts`,
 * `v13.ts`) must agree, except listed divergences.
 *
 * The unclosed `%%{` directives of the cases are part of the run: core reads them as v12's
 * directive regex did (D883).
 */
async function* each(items: CorpusItem[]): AsyncGenerator<CorpusItem> {
  yield* items;
}

describe('cynefin oracle parity with mermaid@12', () => {
  it('matches accept/reject and the model over the gate corpus', async () => {
    const items = await cynefinGateCorpus();
    const report = await runParity({
      adapters: [cynefinAdapter],
      captures: capture,
      corpus: each(items),
      divergences: loadDivergences(fileURLToPath(DIVERGENCES_DIR)),
    });
    const agree = report.results.filter((r) => r.status === 'agree');
    const rejected = agree.filter((r) => !r.oracleAccepted).length;
    process.stdout.write(
      `cynefin parity: ${report.results.length} sources, ${agree.length} agree (${rejected} rejected by both)\n`
    );
    expect(agree.length).toBeGreaterThan(500);
    expect(rejected).toBeGreaterThan(180);
    expect({ unlisted: report.unlisted, disappeared: report.disappeared }).toEqual({
      unlisted: [],
      disappeared: [],
    });
  }, 300_000);
});
