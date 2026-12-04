import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadCapture } from '../capture/reader.ts';
import { loadDivergences } from '../divergences.ts';
import { DIVERGENCES_DIR } from '../registry.ts';
import { runParity } from '../runner.ts';
import type { CorpusItem, ObservedDivergence } from '../types.ts';
import { agentflowGateCorpus, AGENTFLOW_VARIANTS, HEADER_COMMENT_CASE } from './corpus.ts';
import { agentflowAdapter } from './v13.ts';

/** v12's answers, as captured (D863). */
const capture = loadCapture('agentflow');

/**
 * Oracle parity for agentflow (R-COMPAT-2…4, #546) over the lexer gate's whole set: the e2e
 * fixtures, the v12 spec strings and the cases (also in the main parity run, where their
 * divergences are listed in `divergences/agentflow.json`), each in every generated variant that changes
 * it. Accept/reject and the normalised model (`v12.ts`, `v13.ts`: v12's `getSemanticModel()`,
 * the direction and the styling) must agree, except where a variant of a listed source
 * diverges as the source does, or an empty `@{ … }` holds a line separator:
 *
 * - D463: a lone `%` in a label, which mermaid\@12.2.0 failed to lex (the cases below);
 * - D691: a comment before the header that mermaid\@12.2.0 read as a `direction` or a link id and
 *   rejected;
 * - an otherwise empty `@{ … }` that holds only U+2028 or U+2029 gives other metadata than v12:
 *   core's YAML reader reads the separator as text, as js-yaml does, but the metadata differs
 *   after the read;
 * - core's YAML reader rejects anchors and aliases, which js-yaml resolved (listed for the
 *   source in `divergences/agentflow.json`, spec #523).
 *
 * #1368's reading of a shape-data label (#1432) is not a kind here: the adapter bridges it
 * (`bridgeAgentflowV12`, #1548), so those sources are compared in full.
 */
const VARIANT = new RegExp(` \\((${AGENTFLOW_VARIANTS.map(([s]) => s).join('|')})\\)$`);

const LONE_PERCENT = new Set(
  ['diamond', 'pipe', 'round', 'text', 'text-end', 'text-start', 'trap', 'two'].map(
    (c) => `agentflow-cases/percent-${c}`
  )
);

/** Sources with an empty `@{ … }` whose separator variants give other metadata than v12. */
const SEPARATED_YAML = new Set([
  'e2e/nightly-check/9-should-treat-an-empty-metadata-block-as-a-no-op.mmd',
  'v12-specs/parser/agentflow-empty-metadata.spec.ts#1',
  'v12-specs/parser/agentflow-empty-metadata.spec.ts#2',
  'v12-specs/parser/agentflow-empty-metadata.spec.ts#5',
  'v12-specs/parser/agentflow-empty-metadata.spec.ts#8',
  'agentflow-cases/model-empty-metadata',
]);

const ANCHORS = 'agentflow-cases/model-yaml-anchors';

type Kind = 'D463' | 'D691' | 'separated YAML' | 'YAML anchors';

/** Why a gate variant diverges, or undefined when it is not one of the kinds above. */
function classify(d: ObservedDivergence, source: string): Kind | undefined {
  const m = VARIANT.exec(d.id);
  const base = m ? d.id.slice(0, m.index) : d.id;
  const variant = m?.[1];
  if (d.kind === 'accept' && LONE_PERCENT.has(base)) return 'D463';
  if (d.kind === 'accept' && HEADER_COMMENT_CASE.test(base)) return 'D691';
  if (d.kind === 'reject' && base === ANCHORS && d.detail.startsWith('SHAPE_DATA'))
    return 'YAML anchors';
  if (
    (variant === 'line separators' || variant === 'paragraph separators') &&
    SEPARATED_YAML.has(base) &&
    /@\{[^}]*[\u2028\u2029]/.test(source)
  )
    return 'separated YAML';
  return undefined;
}

async function* each(items: CorpusItem[]): AsyncGenerator<CorpusItem> {
  yield* items;
}

describe('agentflow oracle parity with mermaid@12 over the gate corpus', () => {
  it('matches accept/reject and the model, but for the listed kinds', async () => {
    const items = await agentflowGateCorpus();
    const sources = new Map(items.map((i) => [i.id, i.source]));
    const report = await runParity({
      adapters: [agentflowAdapter],
      captures: capture,
      corpus: each(items),
      divergences: loadDivergences(fileURLToPath(DIVERGENCES_DIR)),
    });
    const agree = report.results.filter((r) => r.status === 'agree').length;
    const counts: Record<string, number> = {};
    const unclassified: string[] = [];
    for (const d of report.unlisted) {
      const kind = classify(d, sources.get(d.id) ?? '');
      if (kind) counts[kind] = (counts[kind] ?? 0) + 1;
      else unclassified.push(`[${d.kind}] ${d.id}: ${d.detail.slice(0, 300)}`);
    }
    process.stdout.write(
      `agentflow gate parity: ${report.results.length} sources, ${agree} agree, ` +
        `${report.expected.length} listed, ${JSON.stringify(counts)}\n`
    );
    expect(unclassified).toEqual([]);
    expect(report.disappeared).toEqual([]);
    expect(report.results.length).toBe(items.length);
    expect(counts).toEqual({
      D463: 50,
      D691: 24,
      'separated YAML': 12,
      'YAML anchors': 6,
    });
  }, 600_000);
});
