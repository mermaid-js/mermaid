import { fileURLToPath } from 'node:url';
import { loadDivergences } from '../divergences.ts';
import { DIVERGENCES_DIR } from '../registry.ts';
import { grammarTokens } from './grammar/sequence-grammar.ts';

/**
 * D875: sequence takes mermaid-js/mermaid#8830 ahead of the oracle bump. Right after an arrow a
 * `-` or `+` is the activation shortcut (`John-->>-xAlice` sends to `xAlice` and deactivates
 * `John`). The oracle, mermaid 12.4.1 (D873), has no such rule: it reads `-x` there as a cross
 * arrow and rejects these sources, which v13 accepts.
 *
 * They are the `accept` entries of `divergences/sequence.json` that D875 owns. The gates that
 * compare v13's tokens or verdicts with the captured ones leave them out, and check that each
 * still differs, so the list cannot go stale. The oracle bump that carries the fix removes the
 * entries, and this file with them.
 */
export const D875_ACCEPTS: ReadonlySet<string> = new Set(
  loadDivergences(fileURLToPath(DIVERGENCES_DIR))
    .filter((d) => d.owner === 'D875' && d.kind === 'accept')
    .map((d) => d.id)
);

/**
 * The divergence id a gate corpus item stands for: a commented copy stands for its source, and
 * a fixture's id there (`e2e/<tier>/…`) is its parity id (`e2e/diagrams/sequence/<tier>/…`).
 */
export const d875Id = (id: string): string =>
  id.replace(/ \(commented\)$/, '').replace(/^e2e\/(?!diagrams\/)/, 'e2e/diagrams/sequence/');

/** Whether the gate corpus item `id` is a D875 source or a commented copy of one. */
export const isD875 = (id: string): boolean => D875_ACCEPTS.has(d875Id(id));

/** The grammar's arrow tokens (each enters `ARROW_END`): `SOLID_ARROW`, `DOTTED_CROSS`, … */
const ARROW = /^(?:BIDIRECTIONAL_)?(?:SOLID|DOTTED|STICK)_[A-Z_]+$/;

/**
 * Whether D875 explains why mermaid\@12 (12.4.1) rejects a generated sentence the grammar
 * accepts: an arrow, then the `-` shortcut, then a participant id starting with `x` or `X`,
 * which 12.4.1 lexes as a cross arrow (`-x`) and so rejects. Any other `-` or `+` right after
 * an arrow lexes the same either way.
 */
export function d875Sentence(text: string): boolean {
  const { tokens } = grammarTokens(text);
  return tokens.some(
    (t, i) =>
      t.name === 'MINUS' &&
      ARROW.test(tokens[i - 1]?.name ?? '') &&
      tokens[i + 1]?.name === 'ACTOR' &&
      /^\s*x/i.test(tokens[i + 1]?.text ?? '')
  );
}
