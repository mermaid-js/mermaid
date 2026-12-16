// cspell:words compl complexity acctitle accdescr
import { describe, expect, it } from 'vitest';
import { loadCapture } from '../capture/reader.ts';
import { runParity } from '../runner.ts';
import { hasUnknownEntityName } from '../v12-entities.ts';
import { cynefinMutants, MUTANTS } from './fuzz.ts';
import { cynefinAdapter } from './v13.ts';

/** v12's answers, as captured (D863). */
const capture = loadCapture('cynefin');

/**
 * Fuzzing (spec #423 "Testing", #465): the corpus and the quirk cases, mutated with fragments of
 * the syntax and its traps, through mermaid\@12 and v13. Accept/reject and the normalised model
 * must agree on every mutant.
 *
 * Each mutant inserts one fragment at an offset of the body (front matter is core's), replaces
 * a character with it, or cuts a span, from a seeded generator, so a failure names a
 * reproducible mutant. A mutant no adapter claims (the header cut) must be one v12 does not
 * detect either. The reference implementation's 51 fragments are
 * not on this machine (GAPS.md); {@link FRAGMENTS} is built from the spec's quirks instead.
 *
 * The known differences are core's directive reading, which every type shares, and only these
 * ({@link coreDirective}; the run prints how many mutants they exempt, and asserts it is few):
 * - a `%%{` with its `}%%` on a later line: v12's `directiveRegex` cut it short when a word
 *   follows the name and parsed on; core runs the directive to its `}%%` over line breaks;
 * - a closed one-line directive that v12's `directiveRegex` (`diagram-api/regexes.ts`) cuts
 *   short: a word right after `%%{name:` or after a bare `%%{name` ends its match, so
 *   `%%{init: x{}}%%` lost only `%%{init: x` and the rest reached v12's lexer; core removes the
 *   whole `%%{…}%%`.
 * Any other directive is compared: a closed one on one line (the "mid-line directive eats its
 * newline" quirk), and one that no later `}%%` closes, which core reads as v12's regex did
 * (D884).
 *
 * A mutant that holds a `#name;` core cannot decode is exempt too: v13 keeps the name as written
 * where v12 made it `&name;` (D561, `hasUnknownEntityName`).
 */
/** v12's `directiveRegex` (`mermaid@12.2.0` `diagram-api/regexes.ts`), which `removeDirectives` cut. */
// eslint-disable-next-line mermaid/no-nested-quantifier -- v12's released directiveRegex is the oracle; small inputs only
const DIRECTIVE = /%{2}{\s*(?:(\w+)\s*:|(\w+))\s*(?:(\w+)|((?:(?!}%{2}).|\r?\n)*))?\s*(?:}%{2})?/gi;

/** Whether `source` has a directive that v12 and core read differently (see above). */
function coreDirective(source: string): boolean {
  for (let at = source.indexOf('%%{'); at >= 0; at = source.indexOf('%%{', at + 3)) {
    const close = source.indexOf('}%%', at + 3);
    if (close >= 0 && /[\n\r]/.test(source.slice(at, close))) return true;
  }
  for (const m of source.matchAll(DIRECTIVE)) {
    const close = source.indexOf('}%%', m.index + 3);
    if (close >= 0 && m.index + m[0].length !== close + 3) return true;
  }
  return false;
}

describe('cynefin fuzzing against mermaid@12', () => {
  it('agrees on accept/reject and the model for every mutant', async () => {
    const items = await cynefinMutants();
    const report = await runParity({
      adapters: [cynefinAdapter],
      captures: capture,
      corpus: items,
      divergences: [],
    });
    const byId = new Map(items.map((i) => [i.id, i]));
    const core = (id: string) => {
      const source = byId.get(id)?.source ?? '';
      return coreDirective(source) || hasUnknownEntityName(source);
    };
    // D946: v13 accepts bare `cynefin` (e.g. when a mutant inserts `%% c` before `-beta`), which
    // v12 rejected with `No diagram type detected`.
    const bareHeader = (d: (typeof report.unlisted)[number]) =>
      d.kind === 'accept' && /^No diagram type detected.*:\s*cynefin(?:[\s:]|$)/s.test(d.detail);
    const unexpected = report.unlisted.filter((d) => !core(d.id) && !bareHeader(d));
    const compared = report.results.filter((r) => r.status !== 'skipped');
    const accepted = compared.filter((r) => r.oracleAccepted).length;
    process.stdout.write(
      `cynefin fuzz: ${items.length} mutants, ${compared.length} compared, ${accepted} accepted by v12, ${report.unlisted.length - unexpected.length} exempt (core: directive reading, unknown entity names)\n`
    );
    // A source no adapter claims is skipped: v12 and v13 must agree it is not cynefin. A body
    // that starts with `---` is a front-matter error in v12 before any detector runs.
    const detection: string[] = [];
    for (const r of report.results.filter((x) => x.status === 'skipped')) {
      const item = byId.get(r.id) ?? { id: r.id, source: '' };
      const source = item.source;
      const v12 = capture.get(item, 'parse');
      const v12Detected =
        v12.accepted || !/No diagram type detected|Diagrams beginning with ---/.test(v12.error);
      if (v12Detected !== cynefinAdapter.detect(source)) detection.push(r.id);
    }
    expect(detection.slice(0, 10)).toEqual([]);
    expect(compared.length).toBeGreaterThan(MUTANTS * 0.6);
    expect(accepted).toBeGreaterThan(MUTANTS * 0.15);
    // Closed one-line directives are compared, not exempt.
    const directives = compared.filter((r) => {
      const source = byId.get(r.id)?.source ?? '';
      return source.includes('%%{') && !coreDirective(source);
    });
    expect(directives.length).toBeGreaterThan(50);
    // The exemptions stay a small share of the mutants (most do not touch a directive).
    expect(report.unlisted.length - unexpected.length).toBeLessThan(MUTANTS * 0.03);
    expect(unexpected.slice(0, 10)).toEqual([]);
  }, 300_000);
});
