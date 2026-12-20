import { describe, expect, it } from 'vitest';
import { loadCapture } from '../capture/reader.ts';
import { fileURLToPath } from 'node:url';
import { loadDivergences } from '../divergences.ts';
import { DIVERGENCES_DIR } from '../registry.ts';
import { runParity } from '../runner.ts';
import type { CorpusItem } from '../types.ts';
import { railroadGateCorpus } from './corpus.ts';
import { RAILROAD_ADAPTERS } from './v13.ts';

/** v12's answers, as captured (D863). */
const capture = loadCapture('railroad');

/**
 * Oracle parity for railroad (R-COMPAT-2…4, #610) over the lexer gates' whole set: the e2e
 * fixtures and v12 spec strings (also in the main parity run), the cases, each also with CRLF
 * line breaks and with comment lines added. Accept/reject and the normalised model (`v12.ts`,
 * `v13.ts`: rules in order with duplicates, each definition as the seven-kind tree, title,
 * accTitle, accDescr) must agree per notation, except listed divergences (`divergences/railroad.json`:
 * an empty front matter block, core's).
 *
 * The unclosed `%%{` directives of the corpus are part of the run: core reads them as v12's
 * directive regex did (D884).
 */

async function* each(items: CorpusItem[]): AsyncGenerator<CorpusItem> {
  yield* items;
}

describe('railroad oracle parity with mermaid@12', () => {
  it('matches accept/reject and the model per notation over the gate corpus', async () => {
    const items = await railroadGateCorpus();
    const report = await runParity({
      adapters: RAILROAD_ADAPTERS,
      captures: capture,
      corpus: each(items),
      divergences: loadDivergences(fileURLToPath(DIVERGENCES_DIR)),
    });
    const counts: Record<string, { accepted: number; rejected: number }> = {};
    for (const r of report.results) {
      if (r.status !== 'agree' || !r.adapter) continue;
      const c = (counts[r.adapter] ??= { accepted: 0, rejected: 0 });
      if (r.oracleAccepted) c.accepted++;
      else c.rejected++;
    }
    process.stdout.write(
      `railroad parity: ${report.results.length} sources; agree ${JSON.stringify(counts)}\n`
    );
    expect({ unlisted: report.unlisted, disappeared: report.disappeared }).toEqual({
      unlisted: [],
      disappeared: [],
    });
    // Each notation is compared on both outcomes.
    for (const a of RAILROAD_ADAPTERS) {
      expect(counts[a.id]?.accepted ?? 0, a.id).toBeGreaterThan(40);
      expect(counts[a.id]?.rejected ?? 0, a.id).toBeGreaterThan(20);
    }
  }, 600_000);
});
