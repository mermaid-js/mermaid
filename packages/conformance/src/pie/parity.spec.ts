import { describe, expect, it } from 'vitest';
import { loadCapture } from '../capture/reader.ts';
import { beforeFenceResults, BEFORE_FENCE_COMMENTED } from '../before-fence.ts';
import { runParity } from '../runner.ts';
import { loadDivergences } from '../divergences.ts';
import { fileURLToPath } from 'node:url';
import { DIVERGENCES_DIR } from '../registry.ts';
import type { CorpusItem } from '../types.ts';
import { pieGateCorpus } from './corpus.ts';
import { pieAdapter } from './v13.ts';

/** v12's answers, as captured (D863). */
const capture = loadCapture('pie');

/**
 * Oracle parity for pie (R-COMPAT-2…4, #305) over the lexer gate's whole set: the e2e fixtures
 * and v12 spec strings (also in the main parity run), the quirks, the parser cases and the
 * line-separator cases, each also with CRLF line breaks and with comment lines added.
 * Accept/reject and the normalised model (`v12.ts`, `v13.ts`) must agree, except listed
 * divergences.
 *
 * The unclosed `%%{` directives of the corpus (`pie-cases/unclosed directive …`) are part of the
 * run: core reads them as v12's directive regex did (D868).
 *
 * Excluded: {@link BEFORE_FENCE_COMMENTED}, the commented copy of the fixture with a `%%`
 * line above its front matter (D704; the reason is in `before-fence.ts`).
 */

async function* each(items: CorpusItem[]): AsyncGenerator<CorpusItem> {
  yield* items;
}

describe('pie oracle parity with mermaid@12', () => {
  it('matches accept/reject and the model over the gate corpus', async () => {
    const items = (await pieGateCorpus()).filter((i) => i.id !== BEFORE_FENCE_COMMENTED);
    const report = await runParity({
      adapters: [pieAdapter],
      captures: capture,
      corpus: each(items),
      divergences: loadDivergences(fileURLToPath(DIVERGENCES_DIR)),
    });
    const agree = report.results.filter((r) => r.status === 'agree');
    const rejected = agree.filter((r) => !r.oracleAccepted).length;
    process.stdout.write(
      `pie parity: ${report.results.length} sources, ${agree.length} agree (${rejected} rejected by both)\n`
    );
    expect(agree.length).toBeGreaterThan(550);
    expect(rejected).toBeGreaterThan(100);
    expect({ unlisted: report.unlisted, disappeared: report.disappeared }).toEqual({
      unlisted: [],
      disappeared: [],
    });
  }, 300_000);

  it('still rejects the YAML of the commented copy below a `%%` line (D704)', async () => {
    const { items, results } = await beforeFenceResults(capture, pieAdapter, await pieGateCorpus());
    expect(items.length).toBe(1);
    expect(results.map((r) => [r.divergence?.kind, r.divergence?.detail])).toEqual([
      ['reject', expect.stringMatching(/^YAML_SYNTAX/)],
    ]);
  }, 60_000);
});
