/**
 * What the wardley grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import { diagramStart, preprocess } from '@mermaid-js/core/preprocess';
import type { GrammarCapture } from '../../grammar-capture.ts';
import { wardleyGateCorpus } from '../corpus.ts';
import {
  UNCLOSED_DIRECTIVES,
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

/** Rewrite a leading bare `wardley` header to `wardley-beta` so v12 checks the syntax (D946). */
function asV12Header(source: string): string {
  const at = diagramStart(source, preprocess(source));
  if (!/^wardley(?![\w-])/.test(source.slice(at))) return source;
  return `${source.slice(0, at)}wardley-beta${source.slice(at + 7)}`;
}

export const grammarCapture = {
  async sentences() {
    // Unclosed directives stay out of the sentence model: v12 cut the text after them (D884),
    // so they are not wardley token text, and the captured sentences stay as they were.
    const corpus = (await wardleyGateCorpus()).filter(
      (c) => !UNCLOSED_DIRECTIVES.some((p) => c.id.startsWith(p))
    );
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'wardley',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
      },
    ];
  },
  v12: { v12Header: { text: asV12Header } },
} satisfies GrammarCapture;
