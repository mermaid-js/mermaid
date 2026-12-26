import { describe, expect, it } from 'vitest';
import { loadCapture } from '../capture/reader.ts';
import { fileURLToPath } from 'node:url';
import { loadDivergences } from '../divergences.ts';
import { DIVERGENCES_DIR } from '../registry.ts';
import { runParity } from '../runner.ts';
import type { CorpusItem } from '../types.ts';
import { treeViewGateCorpus } from './corpus.ts';
import { treeViewAdapter } from './v13.ts';

/** v12's answers, as captured (D863). */
const capture = loadCapture('treeView');

/**
 * Oracle parity for treeView (R-COMPAT-2…4, #572) over the lexer gate's whole set: the e2e
 * fixtures and the v12 spec strings (also in the main parity run), `corpus/treeView-cases.json`,
 * the recovery set and the line-separator cases, each also with CRLF line breaks and with
 * comment lines added. Accept/reject and the normalised model (`v12.ts`, `v13.ts`: `getRoot()`
 * as a depth-first list of depth, name, node type, icon, class and description, `getCount()`, the
 * title and accessibility) must agree, except the divergences listed in `divergences/treeView.json`.
 *
 * The listed treeView divergences are core's reading, shared by every type, and the second test
 * checks they differ only there ({@link ENTITY_NAMES}):
 * - `e2e/baseline/text/entity-codes-box.mmd`, `e2e/baseline/text/entity-codes.mmd`: a `#name;` whose name core's entity table does not hold stays as written, where
 *   v12 made it `&name;` (D561).
 *
 * The unclosed `%%{` directives of `treeView-cases/unclosed-directive*` agree: core reads them as
 * v12's directive regex did (D884).
 *
 * The lexer gate's other exclusion, `treeView-cases/cypress-custom-config-raw` (core reads front
 * matter after leading blank lines), agrees here: both reject it, v12 for its `---` lines, v13
 * for the blank line its template ends with.
 *
 * {@link ENTITY_NAMES} holds the model paths that differ under D561, by source.
 */
const ENTITY_NAMES: ReadonlyMap<string, RegExp> = new Map([
  ['e2e/baseline/text/entity-codes-box.mmd', /^rows\[3\]\[1\]$/],
  ['e2e/baseline/text/entity-codes.mmd', /^rows\[4\]\[5\]$/],
]);

/** Bare `treeView` accepted by v13 when `commented()` splits `treeView-beta` (D946). */
const BARE_HEADER: ReadonlyMap<string, RegExp> = new Map([
  ['treeView-cases/header-line-separator (commented)', /^No diagram type detected/],
  ['treeView-cases/bare-simple (commented)', /^No diagram type detected/],
  ['treeView-cases/bare-slash-only (commented)', /^No diagram type detected/],
  ['treeView-cases/front-matter (commented)', /^No diagram type detected/],
  ['treeView-cases/box-header-indented (commented)', /^No diagram type detected/],
  ['treeView-cases/bom (commented)', /^No diagram type detected/],
  ['treeView-recovery/text-after-the-header (commented)', /^No diagram type detected/],
  ['treeView-recovery/a-blank-after-the-header (commented)', /^No diagram type detected/],
  ['line separators 23 (commented)', /^No diagram type detected/],
]);

async function* each(items: CorpusItem[]): AsyncGenerator<CorpusItem> {
  yield* items;
}

const run = async () =>
  runParity({
    adapters: [treeViewAdapter],
    captures: capture,
    corpus: each(await treeViewGateCorpus()),
    divergences: loadDivergences(fileURLToPath(DIVERGENCES_DIR)),
  });

describe('treeView oracle parity with mermaid@12', () => {
  it('matches accept/reject and the model over the gate corpus', async () => {
    const report = await run();
    const agree = report.results.filter((r) => r.status === 'agree');
    const rejected = agree.filter((r) => !r.oracleAccepted).length;
    process.stdout.write(
      `treeView parity: ${report.results.length} sources, ${agree.length} agree (${rejected} rejected by both), ${report.expected.length} listed divergences\n`
    );
    expect(agree.length).toBeGreaterThan(900);
    expect(rejected).toBeGreaterThan(100);
    expect({ unlisted: report.unlisted, disappeared: report.disappeared }).toEqual({
      unlisted: [],
      disappeared: [],
    });
  }, 300_000);

  it('differs only in core or D946 bare-header acceptance, where the list says', async () => {
    const report = await run();
    const prefixes = [...ENTITY_NAMES.keys(), ...BARE_HEADER.keys()];
    for (const prefix of prefixes) {
      expect(
        report.expected.some((d) => d.id.startsWith(prefix)),
        prefix
      ).toBe(true);
    }
    for (const d of report.expected) {
      const prefix = prefixes.find((p) => d.id.startsWith(p));
      expect(prefix, d.id).toBeDefined();
      const bare = BARE_HEADER.get(prefix ?? '');
      expect(d.kind, d.id).toBe(bare ? 'accept' : 'model');
      expect(d.detail, d.id).toMatch(bare ?? ENTITY_NAMES.get(prefix ?? '') ?? /^$/);
    }
  }, 300_000);
});
