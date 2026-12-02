import { describe, expect, it } from 'vitest';
import { loadCapture } from '../capture/reader.ts';
import { FUZZ_DEFAULTS, FUZZ_NOTATIONS } from './fuzz.ts';
import { railroadFuzzParity } from './fuzz-parity.ts';

const { count: COUNT, seed: SEED } = FUZZ_DEFAULTS;

/** v12's answers: the capture holds this run (`model-capture.ts`, D863). */
const V12 = { captures: loadCapture('railroad') };

/**
 * The reference implementation's AST-equality fuzz, adopted as a parity property (spec #526 T2,
 * D325): per notation, {@link COUNT} generated inputs (`fuzz.ts`: mutated corpus inputs, random
 * token pieces, well-formed grammars of random shape, and those mutated) go through mermaid\@12 and
 * v13. The reference implementation compared its own trees with `@mermaid-js/parser`'s; here the
 * comparison is the parity adapters': accept/reject, and the model v12's parsers built from those
 * trees (rules in order, each definition as the seven-kind tree, title, accTitle, accDescr). Inputs
 * that reach a difference in core's preprocess (`coreDifference`, `fuzz-parity.ts`) are left out,
 * and the run prints how many. Both outcomes must be common, or the comparison says little.
 *
 * It runs the default count and seed, which the capture holds. A run with another count or seed
 * needs a live mermaid\@12, so it is a command, `cli/railroad-fuzz.ts`, run as
 * `pnpm --filter \@mermaid-js/conformance fuzz:railroad` with `RAILROAD_FUZZ` (the count) and
 * `RAILROAD_FUZZ_SEED` (the seed) set.
 */
describe.each(FUZZ_NOTATIONS)('railroad fuzz parity ($notation)', (n) => {
  it('agrees with mermaid@12 on mutated and generated inputs', async () => {
    const { inputs, accepted, core, diverging } = await railroadFuzzParity(n, V12, COUNT, SEED);
    process.stdout.write(
      `railroad ${n.notation} fuzz: ${inputs} inputs, ${accepted} accepted by v12, ${core} left out (core's preprocess and entity names)\n`
    );
    expect(diverging.slice(0, 10)).toEqual([]);
    expect(core).toBeLessThan(COUNT / 10);
    expect(accepted).toBeGreaterThan(inputs / 8);
    expect(accepted).toBeLessThan(inputs * 0.8);
  }, 600_000);
});
