/**
 * What the venn grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import { diagramStart, preprocess } from '@mermaid-js/core/preprocess';
import type { GrammarCapture } from '../../grammar-capture.ts';
import { vennSentenceCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

/** Rewrite a leading bare `venn` header to `venn-beta` so v12 checks the syntax (D946). */
function asV12Header(source: string): string {
  const at = diagramStart(source, preprocess(source));
  if (!/^venn(?![\w-])/i.test(source.slice(at))) return source;
  return `${source.slice(0, at)}${source.slice(at, at + 4)}-beta${source.slice(at + 4)}`;
}

export const grammarCapture = {
  async sentences() {
    const corpus = await vennSentenceCorpus();
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'venn',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
      },
    ];
  },
  v12: { v12Header: { text: asV12Header } },
} satisfies GrammarCapture;
