/**
 * What the treeView grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import { diagramStart, preprocess } from '@mermaid-js/core/preprocess';
import type { GrammarCapture } from '../../grammar-capture.ts';
import { treeViewGateCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

/** Rewrite a leading bare `treeView` header to `treeView-beta` so v12 checks the syntax (D946). */
function asV12Header(source: string): string {
  const at = diagramStart(source, preprocess(source));
  if (!/^treeView(?![\w-])/.test(source.slice(at))) return source;
  return `${source.slice(0, at)}treeView-beta${source.slice(at + 8)}`;
}

export const grammarCapture = {
  async sentences() {
    // Unclosed directives stay out of the sentence model: v12 cut the text after them (D884),
    // so they are not treeView token text, and the captured sentences stay as they were.
    const corpus = (await treeViewGateCorpus()).filter(
      (c) => !c.id.startsWith('treeView-cases/unclosed-directive')
    );
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'treeView',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
      },
    ];
  },
  v12: { v12Header: { text: asV12Header } },
} satisfies GrammarCapture;
