/**
 * The oracle parity run against a live mermaid\@12 (R-COMPAT-2…4, R-TEST-1): QA's run over an
 * external folder, `PARSE_FIXTURE_PATH=<dir>` (D65), which no capture can hold. Without it, the
 * in-repo fixtures, as `parity.spec.ts` compares them with the capture (D863).
 *
 * Exits 1 when a difference is not listed or a listed one disappeared. Usage:
 * `PARSE_FIXTURE_PATH=<dir> pnpm --filter @mermaid-js/conformance oracle`. #1619 removes it with v12.
 */
import { fileURLToPath } from 'node:url';
import { loadDivergences, loadOracle, resolveCorpus, runParity } from '../index.ts';
import { DIVERGENCES_DIR, PARITY_SUITES } from '../registry.ts';

const report = await runParity({
  adapters: PARITY_SUITES.map((s) => s.adapter),
  corpus: resolveCorpus(process.env, PARITY_SUITES),
  divergences: loadDivergences(fileURLToPath(DIVERGENCES_DIR)),
  oracle: await loadOracle(),
});
const count = (status: string) => report.results.filter((r) => r.status === status).length;
process.stdout.write(
  `oracle parity: ${report.results.length} sources, ${count('agree')} agree, ` +
    `${report.expected.length} listed divergences, ${count('skipped')} skipped\n`
);
for (const d of report.unlisted) process.stdout.write(`unlisted: ${d.id} ${d.kind}: ${d.detail}\n`);
for (const d of report.disappeared) process.stdout.write(`disappeared: ${JSON.stringify(d)}\n`);
process.exitCode = report.ok ? 0 : 1;
