import { describe, expect, it } from 'vitest';
import { loadCapture } from '../capture/reader.ts';
import { fileURLToPath } from 'node:url';
import { parseEventModel } from '@mermaid-js/diagram-eventmodeling/testing';
import { LineIndex } from '@mermaid-js/core/parser-kit';
import { preprocess } from '@mermaid-js/core/preprocess';
import { loadDivergences } from '../divergences.ts';
import { DIVERGENCES_DIR } from '../registry.ts';
import { beforeFenceResults, BEFORE_FENCE_COMMENTED } from '../before-fence.ts';
import { runParity } from '../runner.ts';
import type { CorpusItem } from '../types.ts';
import { eventModelingGateCorpus } from './corpus.ts';
import { eventModelingAdapter } from './v13.ts';

/** v12's answers, as captured (D863). */
const capture = loadCapture('eventmodeling');

/**
 * Oracle parity for event modeling (R-COMPAT-2…4, #602) over the lexer gate's whole set: the
 * e2e fixtures and the v12 spec strings (both also in the main parity run), and
 * `corpus/eventmodeling-cases.json` with the recovery set, each also with CRLF line breaks and
 * with comment lines added. Accept/reject and the normalised model (`v12.ts`, `v13.ts`: v12's
 * `getState()` lanes, boxes and relations, its AST's lists, the title and accessibility) must
 * agree, except the divergences listed in `divergences/eventmodeling.json`.
 *
 * The second test checks they differ only where {@link LISTED} says: the maintainer's fixes
 * D522 (one lane per namespace: lanes, the boxes in them, and an inferred relation that now
 * finds its source in the same lane), D523 (data text: box text only), and #8653 (balanced
 * data and the GWT forms, ahead of the oracle bump). The unclosed `%%{` directives of the
 * cases agree: core reads them as v12's directive regex did (D884).
 */
/** A model divergence whose every differing path matches `path`. */
const only = (path: RegExp) => ({
  kind: 'model',
  detail: (detail: string) => detail.split(', ').every((p) => path.test(p)),
});
const D523 = only(/^boxes\[\d+\]\.text$/);
/** #8653's closer fix splits one greedy data token into frames, changing only their model rows. */
const D8653_MODEL = only(
  /^(?:boxes(?:\.length|\[\d+\]\.text)|frames(?:\.length|\[\d+\]\.data)|lanes\.length)$/
);
/** An accept/reject divergence whose detail is an error message. */
const outcome = (kind: 'accept' | 'reject') => ({
  kind,
  detail: (detail: string) => detail.length > 0,
});
const D8653_ACCEPT = outcome('accept');
const D8653_REJECT = outcome('reject');
/**
 * D523 with tabs: v13 expands them to 4-column tab stops, the reference implementation's
 * `blockText` keeps them.
 */
const D523_TABS = only(/^(?:boxes|dataBlocks)\[\d+\]\.text$/);
const D522 = only(/^(?:boxes\[\d+\]\.lane|lanes\b.*|relations\[\d+\]\.source)$/);
const LISTED: ReadonlyMap<string, { kind: string; detail: (detail: string) => boolean }> = new Map([
  // The specific `inline-…` cases come before the D523 prefix they would otherwise match.
  ['eventmodeling-cases/inline-greedy', D8653_MODEL],
  ['eventmodeling-cases/inline-dquote-greedy', D8653_MODEL],
  ['eventmodeling-cases/inline-quote-run', D8653_REJECT],
  ['eventmodeling-cases/inline-line-separator', D8653_ACCEPT],
  ['eventmodeling-cases/inline-paragraph-separator', D8653_ACCEPT],
  ['eventmodeling-cases/block-group-first', D8653_REJECT],
  ['eventmodeling-cases/block-closer-followed', D8653_REJECT],
  ['eventmodeling-cases/block-closer-indented', D8653_ACCEPT],
  ['eventmodeling-cases/parser-gwt-qualified-step', D8653_ACCEPT],
  ['eventmodeling-cases/inline-', D523],
  ['e2e/nightly-check/parser-inline-data.mmd', D523],
  ['e2e/nightly-check/layout-data-literal.mmd', D523_TABS],
  ['v12-specs/eventmodeling.test.ts#1', D523],
  ['e2e/nightly-check/parser-namespace-repeated.mmd', D522],
  ['e2e/nightly-check/parser-same-lane.mmd', D522],
]);

async function* each(items: CorpusItem[]): AsyncGenerator<CorpusItem> {
  yield* items;
}

/** Leaves out {@link BEFORE_FENCE_COMMENTED} (D704), checked on its own below. */
const run = async () =>
  runParity({
    adapters: [eventModelingAdapter],
    captures: capture,
    corpus: each((await eventModelingGateCorpus()).filter((i) => i.id !== BEFORE_FENCE_COMMENTED)),
    divergences: loadDivergences(fileURLToPath(DIVERGENCES_DIR)),
  });

/** v12's syntax errors (Langium) and detection failures, which carry no DB message. */
const NOT_THROWN = /Parsing failed|Lexer error|Parse error|No diagram type detected/;

describe('event modeling oracle parity with mermaid@12', () => {
  it('matches accept/reject and the model over the gate corpus', async () => {
    const report = await run();
    const agree = report.results.filter((r) => r.status === 'agree');
    const rejected = agree.filter((r) => !r.oracleAccepted).length;
    process.stdout.write(
      `eventmodeling parity: ${report.results.length} sources, ${agree.length} agree (${rejected} rejected by both), ${report.expected.length} listed divergences\n`
    );
    expect(agree.length).toBeGreaterThan(700);
    expect(rejected).toBeGreaterThan(300);
    expect({ unlisted: report.unlisted, disappeared: report.disappeared }).toEqual({
      unlisted: [],
      disappeared: [],
    });
  }, 300_000);

  it('differs only where the list says (D522, D523, #8653)', async () => {
    const report = await run();
    const prefixes = [...LISTED.keys()];
    for (const prefix of prefixes) {
      expect(
        report.expected.some((d) => d.id.startsWith(prefix)),
        prefix
      ).toBe(true);
    }
    for (const d of report.expected) {
      const prefix = prefixes.find((p) => d.id.startsWith(p));
      expect(prefix, d.id).toBeDefined();
      const listed = LISTED.get(prefix ?? '');
      expect(d.kind, d.id).toBe(listed?.kind);
      expect(listed?.detail(d.detail), `${d.id}: ${d.detail}`).toBe(true);
    }
  }, 300_000);

  it('still rejects the YAML of the commented copy below a `%%` line (D704)', async () => {
    const corpus = await eventModelingGateCorpus();
    const { items, results } = await beforeFenceResults(capture, eventModelingAdapter, corpus);
    expect(items.length).toBe(1);
    expect(results.map((r) => [r.divergence?.kind, r.divergence?.detail])).toEqual([
      ['reject', expect.stringMatching(/^YAML_SYNTAX/)],
    ]);
  }, 60_000);

  it("reports the duplicate frame id v12's DB threw, location-free, at v12's line", async () => {
    const missing: string[] = [];
    let thrown = 0;
    for (const item of await eventModelingGateCorpus()) {
      const v12 = capture.get(item, 'parse');
      if (v12.accepted || NOT_THROWN.test(v12.error)) continue;
      thrown++;
      // v12 counted lines after the front matter, v13 from the source's first line (#527, D947).
      const pre = preprocess(item.source);
      const index = new LineIndex(item.source);
      const lines = index.position(pre.bodyStart).line;
      const match = /^(.*) on line (\d+)$/.exec(v12.error);
      const expectedMessage = match ? `${match[1]}. Give each frame its own id.` : v12.error;
      const expectedLine = match ? Number(match[2]) + lines : undefined;
      const errors = parseEventModel(item.source).diagnostics.filter((d) => d.severity === 'error');
      const matched = errors.some(
        (d) =>
          d.message === expectedMessage &&
          (expectedLine === undefined || index.position(d.range.start).line + 1 === expectedLine)
      );
      if (!matched) missing.push(`${item.id}: ${v12.error}`);
    }
    expect(thrown).toBeGreaterThan(15);
    expect(missing).toEqual([]);
  }, 300_000);
});
