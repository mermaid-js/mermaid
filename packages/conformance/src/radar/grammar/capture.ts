/**
 * What the radar grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import { diagramStart, preprocess } from '@mermaid-js/core/preprocess';
import type { GrammarCapture } from '../../grammar-capture.ts';
import { radarGateCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

/** Rewrite a leading bare `radar` header to `radar-beta` so v12 checks the syntax (D946). */
function asV12Header(source: string): string {
  const at = diagramStart(source, preprocess(source));
  if (!/^radar(?![\w-])/.test(source.slice(at))) return source;
  return `${source.slice(0, at)}radar-beta${source.slice(at + 5)}`;
}

export const grammarCapture = {
  async sentences() {
    // The dev diagram is core's to reject (see `differential.spec.ts`): no token text from it.
    // Unclosed directives stay out of the sentence model: v12 cut the text after them (D884),
    // so it is not radar token text, and the captured sentences stay as they were.
    const corpus = (await radarGateCorpus()).filter(
      (c) =>
        !c.id.startsWith('radar-cases/unclosed-directive') &&
        !c.id.startsWith('dev-diagrams/knsv/knsv2-03-radar.mmd')
    );
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'radar',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
      },
    ];
  },
  v12: { v12Header: { text: asV12Header } },
} satisfies GrammarCapture;
