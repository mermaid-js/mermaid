/**
 * What the requirement grammar specs compare with v12, for the capture (`grammar-capture.ts`):
 * the sentences `sentences.spec.ts` generates, and the verdicts `v12Disagrees` reads beyond
 * plain mermaid\@12's parse: the decided oracle's (D431's and D432's lexer rules,
 * `decidedOracle`) on the source and on the source with each line break the grammar reads as a
 * blank joined into a space (`joinSwallowed`).
 */
import { capturedParse } from '../../grammar-capture.ts';
import type { GrammarCapture, GrammarV12 } from '../../grammar-capture.ts';
import type { Oracle } from '../../oracle.ts';
import type { CorpusItem } from '../../types.ts';
import { decidedOracle, requirementCases, requirementCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  joinSwallowed,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';
import type { V12Parser } from './reference.ts';

/** A leading front-matter block. */
const FRONT_MATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n/;

/** The decided oracle, loaded once, by the capture command only. */
let decided: Promise<Oracle> | undefined;
const decidedParse = async (text: string) =>
  capturedParse(await (await (decided ??= decidedOracle())).parse(text));

export const grammarCapture = {
  async sentences() {
    const corpus = [...(await requirementCorpus()), ...requirementCases()];
    const bodies = new Set(corpus.map((c) => c.source.replace(FRONT_MATTER, '')));
    const model = learnSentenceModel([...bodies]);
    return [
      {
        name: 'requirement',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
      },
    ];
  },
  v12: {
    decided: { ask: decidedParse },
    decidedJoined: { text: joinSwallowed, ask: decidedParse },
  },
} satisfies GrammarCapture;

/**
 * The plain and the decided oracle as `v12Disagrees` asks them about `item`, and about `from`,
 * the item a generated variant was made from, answered from the capture. Any other text throws.
 */
export function capturedOracles(
  v12: GrammarV12,
  item: CorpusItem,
  from?: CorpusItem
): { decided: V12Parser; plain: V12Parser } {
  const unknown = (text: string) =>
    new Error(`no captured verdict on ${JSON.stringify(text)} for "${item.id}"`);
  const on = (text: string, answer: (of: CorpusItem) => { accepted: boolean; error?: string }) => {
    if (text === item.source) return Promise.resolve(answer(item));
    if (from !== undefined && text === from.source) return Promise.resolve(answer(from));
    return undefined;
  };
  return {
    plain: {
      parse: (text) => on(text, (of) => v12.parse(of)) ?? Promise.reject(unknown(text)),
    },
    decided: {
      parse: (text) => {
        const answer = on(text, (of) => v12.verdict(of, 'decided'));
        if (answer) return answer;
        if (text !== joinSwallowed(item.source)) return Promise.reject(unknown(text));
        return Promise.resolve(v12.verdict(item, 'decidedJoined'));
      },
    },
  };
}
