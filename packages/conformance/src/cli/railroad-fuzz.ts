/**
 * The railroad fuzz parity (`railroad/fuzz.spec.ts`) with another count or seed, against a live
 * mermaid\@12: no capture holds those inputs (D863, decision 1 of the #1044 review). #1619
 * removes it with v12. Environment: `RAILROAD_FUZZ`, inputs per notation, and
 * `RAILROAD_FUZZ_SEED`, the seed (defaults: the spec's run).
 *
 * Prints each notation's counts and its first ten unlisted differences, and exits 1 when there
 * is one. Usage: `pnpm --filter @mermaid-js/conformance fuzz:railroad`.
 */
import { loadOracle } from '../oracle.ts';
import { FUZZ_DEFAULTS, FUZZ_NOTATIONS } from '../railroad/fuzz.ts';
import { railroadFuzzParity } from '../railroad/fuzz-parity.ts';

const count = Number(process.env.RAILROAD_FUZZ ?? FUZZ_DEFAULTS.count);
const seed = Number(process.env.RAILROAD_FUZZ_SEED ?? FUZZ_DEFAULTS.seed);
if (!Number.isInteger(count) || !Number.isInteger(seed))
  throw new TypeError('RAILROAD_FUZZ and RAILROAD_FUZZ_SEED must be integers');

const oracle = await loadOracle();
let failed = false;
for (const n of FUZZ_NOTATIONS) {
  const run = await railroadFuzzParity(n, { oracle }, count, seed);
  process.stdout.write(
    `railroad ${n.notation} fuzz, seed ${seed}: ${run.inputs} inputs, ${run.accepted} accepted by v12, ` +
      `${run.core} left out (core's preprocess and entity names), ${run.diverging.length} differ\n`
  );
  for (const d of run.diverging.slice(0, 10)) process.stdout.write(`  ${d}\n`);
  failed ||= run.diverging.length > 0;
}
process.exitCode = failed ? 1 : 0;
