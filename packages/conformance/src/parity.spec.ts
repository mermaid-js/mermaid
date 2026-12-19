import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadDivergences, resolveCorpus, runParity } from './index.ts';
import { DIVERGENCES_DIR, PARITY_SUITES } from './registry.ts';

/**
 * The oracle parity suite (R-COMPAT-2…4): the in-repo fixtures of every registered diagram, with
 * v12's answers read from the capture (`captured/v12/`, D863). It reads no environment. QA's run
 * over an external folder (D65) needs a live mermaid\@12, since no capture can hold an outside
 * folder, so it is a command, `cli/oracle-parity.ts`, run as
 * `pnpm --filter \@mermaid-js/conformance oracle` with `PARSE_FIXTURE_PATH=<dir>` set.
 */
describe('oracle parity with mermaid@12', () => {
  it('matches accept/reject and the normalised model, except listed divergences', async () => {
    const report = await runParity({
      adapters: PARITY_SUITES.map((s) => s.adapter),
      corpus: resolveCorpus({}, PARITY_SUITES),
      divergences: loadDivergences(fileURLToPath(DIVERGENCES_DIR)),
    });
    const count = (status: string) => report.results.filter((r) => r.status === status).length;
    process.stdout.write(
      `oracle parity: ${report.results.length} sources, ${count('agree')} agree, ` +
        `${report.expected.length} listed divergences, ${count('skipped')} skipped\n`
    );
    expect({ unlisted: report.unlisted, disappeared: report.disappeared }).toEqual({
      unlisted: [],
      disappeared: [],
    });
  }, 600_000);
});
