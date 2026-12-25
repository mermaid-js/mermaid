/**
 * The railroad fuzz parity run (spec #526 T2, D325): per notation, generated inputs through v12
 * and v13's parity adapters. `fuzz.spec.ts` runs it with the defaults against the capture (D863);
 * `cli/railroad-fuzz.ts` runs it with another count or seed against a live mermaid\@12, which no
 * capture can hold (decision 1 of the #1044 review).
 */
import { preprocess } from '@mermaid-js/core/preprocess';
import { CAPTURERS } from '../capture/capture.ts';
import { grammarV12 } from '../grammar-capture.ts';
import { runParity } from '../runner.ts';
import type { RunParityOptions } from '../runner.ts';
import { hasUnknownEntityName } from '../v12-entities.ts';
import type { CorpusItem } from '../types.ts';
import { railroadCorpus } from './corpus.ts';
import { fuzzItems } from './fuzz.ts';
import { asV12Names, grammarCapture } from './grammar/capture.ts';
import type { FuzzNotation } from './fuzz.ts';
import { RAILROAD_ADAPTERS } from './v13.ts';

/** v12's `directiveRegex` (`mermaid@12.2.0` `diagram-api/regexes.ts`), which `removeDirectives` cut. */
// eslint-disable-next-line mermaid/no-nested-quantifier -- v12's released directiveRegex is the oracle; small inputs only (D325)
const DIRECTIVE = /%{2}{\s*(?:(\w+)\s*:|(\w+))\s*(?:(\w+)|((?:(?!}%{2}).|\r?\n)*))?\s*(?:}%{2})?/gi;

/**
 * Whether `source` reaches a difference in core's preprocess, which every type shares and the
 * parity suite leaves out (as `cynefin/fuzz.spec.ts`): a directive that v12's `directiveRegex`
 * and core read differently (over lines, or cut short by v12; an unclosed one is read alike
 * since D884 and is compared), or a front matter
 * block that v12 and core read differently (an empty one, listed in `divergences/railroad.json`; an
 * indented one, which core reads and v12 did not, as radar's divergences list; YAML that core's
 * reader refuses). So does a `#name;` core cannot decode, which v13 keeps as written and v12 made
 * `&name;` (D561).
 */
export function coreDifference(source: string): boolean {
  // Core's own errors: an unclosed front matter, front matter its YAML reader refuses (v12's
  // js-yaml took a `? key` entry).
  if (preprocess(source).diagnostics.some((d) => d.severity === 'error')) return true;
  for (let at = source.indexOf('%%{'); at >= 0; at = source.indexOf('%%{', at + 3)) {
    const close = source.indexOf('}%%', at + 3);
    // No `}%%` after it: unclosed, and so is every later one.
    if (close < 0) break;
    if (/[\n\r]/.test(source.slice(at, close))) return true;
  }
  for (const m of source.matchAll(DIRECTIVE)) {
    const close = source.indexOf('}%%', m.index + 3);
    if (close >= 0 && m.index + m[0].length !== close + 3) return true;
  }
  return /^\s*---\s*\r?\n---/.test(source) || hasUnknownEntityName(source);
}

/** One notation's run: how many inputs, how many v12 accepted, and where v13 differs. */
export interface FuzzParityRun {
  /** The inputs compared: those that reach no difference in core's preprocess. */
  inputs: number;
  accepted: number;
  /** The inputs left out by {@link coreDifference}. */
  core: number;
  /** Each unlisted difference, with its input. */
  diverging: string[];
}

/** `count` inputs of notation `n` from `seed`, compared with v12's answers from `v12`. */
export async function railroadFuzzParity(
  n: FuzzNotation,
  v12: Pick<RunParityOptions, 'captures' | 'oracle'>,
  count: number,
  seed: number
): Promise<FuzzParityRun> {
  const all = (await railroadCorpus()).map((c) => c.source);
  const items: CorpusItem[] = [];
  let core = 0;
  for (const item of fuzzItems(n, all, count, seed)) {
    if (coreDifference(item.source)) core++;
    else items.push(item);
  }
  const report = await runParity({ adapters: RAILROAD_ADAPTERS, ...v12, corpus: items });
  const source = (id: string) => items.find((i) => i.id === id)?.source ?? '';
  // D967: v13 reads `title` after the first `=` as a name, where v12 read a `title` line and
  // rejected the text. That is the difference only where v12 accepts the text with those
  // `title`s as names.
  const names = v12.oracle ? undefined : grammarV12('railroad', grammarCapture.v12);
  const explained = new Set<string>();
  for (const d of report.unlisted) {
    const text = d.kind === 'accept' ? asV12Names(source(d.id)) : undefined;
    if (text === undefined) continue;
    const item = { id: d.id, source: source(d.id) };
    const verdict = v12.oracle
      ? await CAPTURERS.parse({ id: d.id, source: text }, v12.oracle, { adapters: [] })
      : names!.verdict(item, 'titleAsName');
    if (verdict.accepted) explained.add(d.id);
  }
  return {
    inputs: items.length,
    accepted: report.results.filter((r) => r.oracleAccepted).length,
    core,
    diverging: report.unlisted
      .filter((d) => !explained.has(d.id))
      .map((d) => `${d.id} ${d.kind}: ${JSON.stringify(source(d.id))} (${d.detail})`),
  };
}
