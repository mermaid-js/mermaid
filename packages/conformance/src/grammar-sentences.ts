/**
 * The grammar differential over generated sentences (R-PARSE-9) that every type's
 * `grammar/sentences.spec.ts` runs: random derivations of the type's grammar, weighted by how
 * often its corpus uses each rule, with token texts drawn from the corpus. The hand-written
 * parser must agree with the reference parser on accept/reject and AST shape, and mermaid\@12 on
 * accept/reject, as captured (`grammar-capture.ts`). Each spec keeps its corpus, its exclusions and its type name. Dev and CI only.
 */
import { expect } from 'vitest';
import { generatedSentences } from './grammar-capture.ts';
import type { SentenceRun, SentenceVerdict } from './grammar-capture.ts';

export type { SentenceVerdict } from './grammar-capture.ts';

export interface SentenceDifferential extends SentenceRun {
  /**
   * mermaid\@12's disagreement with the grammar's verdict on `text`, or undefined when it agrees
   * (see {@link v12Differs}). Without it, v12 is not compared.
   */
  v12?: (text: string, accepted: boolean) => Promise<string | undefined>;
}

const verb = (accepted: boolean) => (accepted ? 'accepts' : 'rejects');

/** v12's verdict on a text, as the capture holds it (`grammar-capture.ts`). */
interface V12Verdict {
  accepted: boolean;
  error?: string;
}

/**
 * The usual v12 comparison: `v12` gives v12's captured verdict on the text (`GrammarV12`) and
 * `syntax` reads its verdict on the syntax (undefined where v12 stopped for a reason beyond it,
 * which is not compared).
 */
export function v12Differs<V extends V12Verdict>(
  v12: (text: string) => V,
  syntax: (result: V) => boolean | undefined
): (text: string, accepted: boolean) => Promise<string | undefined> {
  return (text, accepted) =>
    Promise.resolve(
      syntax(v12(text)) === !accepted
        ? `grammar ${verb(accepted)}, mermaid@12 ${verb(!accepted)}`
        : undefined
    );
}

/** What is wrong with one sentence the grammar gave `ref` for. */
async function sentenceDiffs(
  d: SentenceDifferential,
  text: string,
  ref: SentenceVerdict
): Promise<string[]> {
  const hand = d.handWritten(text);
  if (d.syntaxOnly === true && hand.semanticError === true) return [];
  if (ref.accepted !== hand.accepted) {
    return [`grammar ${verb(ref.accepted)}, parser ${verb(hand.accepted)}`];
  }
  const out: string[] = [];
  const refAst = JSON.stringify(ref.ast);
  const handAst = JSON.stringify(hand.ast);
  if (refAst !== handAst) out.push(`AST differs\n  grammar ${refAst}\n  parser  ${handAst}`);
  const v12 = await d.v12?.(text, ref.accepted);
  if (v12 !== undefined) out.push(v12);
  return out;
}

/** Run the differential over `d.sentences` generated sentences and assert it found nothing. */
export async function checkSentences(d: SentenceDifferential): Promise<void> {
  const total = d.sentences ?? 3000;
  const diffs: string[] = [];
  let accepted = 0;
  for (const { seed, text } of generatedSentences(d)) {
    const ref = d.reference(text);
    if (ref.accepted) accepted++;
    const id = `seed ${seed} ${JSON.stringify(text)}`;
    for (const diff of await sentenceDiffs(d, text, ref)) diffs.push(`${id}: ${diff}`);
  }
  process.stdout.write(`${d.name} grammar sentences: ${accepted} of ${total} accepted\n`);
  expect(accepted).toBeGreaterThan(total * (d.minAccepted ?? 0.5));
  expect(diffs.slice(0, 30)).toEqual([]);
}
