// cspell:words compl complexity acctitle accdescr
/**
 * The mutants of `fuzz.spec.ts`, here so the capture command captures v12's answer for each
 * (`model-capture.ts`, #1611). Seeded, so the spec and the command make the same ones.
 */
import { preprocess } from '@mermaid-js/core/preprocess';
import type { CorpusItem } from '../types.ts';
import { cynefinCases, cynefinCorpus } from './corpus.ts';

const FRAGMENTS = [
  'compl',
  'complex',
  'complexity',
  'complicated',
  'clear',
  'clearly',
  'chaotic',
  'confusion',
  'Clear',
  'COMPLEX',
  'cynefin-beta',
  'cynefin-beta:',
  '-->',
  '--->',
  '->',
  '--',
  ':',
  ': "x"',
  '"',
  "'",
  '""',
  '"a"',
  "'b'",
  '"a\nb"',
  '\\',
  '\\"',
  '%%',
  '%% c',
  '%%{',
  '%%{init: {}}%%',
  '}%%',
  'title',
  'title ',
  'title x',
  'accTitle',
  'accTitle:',
  'accTitle: t',
  'accDescr',
  'accDescr {',
  'accDescr { d }',
  'accDescr: d',
  '{',
  '}',
  '---',
  '---\n',
  '\n',
  '\n\n',
  '\r',
  '\r\n',
  '\t',
  ' ',
  ';',
  '@',
  '#',
  'é',
  '😀',
  '#35;',
  '#quot;',
  '&amp;',
  '<br>',
  ' ',
  ' ',
  ' ',
];

/** mulberry32: small, seeded and the same everywhere. */
function rng(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const MUTANTS = 3000;

export function mutants(sources: readonly CorpusItem[]): CorpusItem[] {
  const out: CorpusItem[] = [];
  const r = rng(465);
  const pick = <V>(xs: readonly V[]): V => xs[Math.floor(r() * xs.length)] as V;
  for (let n = 1; n <= MUTANTS; n++) {
    const { id, source } = pick(sources);
    // In the body: front matter is core's, and broken YAML is rejected before cynefin.
    const from = preprocess(source).bodyStart;
    const at = from + Math.floor(r() * (source.length - from + 1));
    const fragment = pick(FRAGMENTS);
    const op = r();
    let to = at;
    let put = fragment;
    let how = `insert ${JSON.stringify(fragment)} at ${at}`;
    if (op >= 0.85) {
      to = at + 1 + Math.floor(r() * 8);
      put = '';
      how = `cut ${at}…${to}`;
    } else if (op >= 0.6) {
      to = at + 1;
      how = `replace ${at} with ${JSON.stringify(fragment)}`;
    }
    const text = source.slice(0, at) + put + source.slice(to);
    out.push({ id: `mutant ${n}: ${id}, ${how}`, source: text });
  }
  return out;
}

/** The mutants of the corpus and the cases, which the spec runs. */
export async function cynefinMutants(): Promise<CorpusItem[]> {
  return mutants([...(await cynefinCorpus()), ...cynefinCases()]);
}
