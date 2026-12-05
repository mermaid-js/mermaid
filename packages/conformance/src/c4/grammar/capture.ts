/**
 * What the C4 grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates, and v12's jison token stream, which the specs read
 * D452's lexing exclusions from (`../d452.ts`).
 */
import type { CorpusItem } from '../../types.ts';
import type { GrammarCapture, GrammarV12 } from '../../grammar-capture.ts';
import { loadJisonLexerOracle } from '../../jison/oracle.ts';
import type { JisonToken } from '../../capture/lexers.ts';
import type { JisonLexerOracle } from '../../jison/oracle.ts';
import { c4Cases, c4Corpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

/** A leading front-matter block. */
const FRONT_MATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n/;

/** v12's C4 lexer, loaded once, by the capture command only. */
let lexer: Promise<JisonLexerOracle> | undefined;

export const grammarCapture = {
  async sentences() {
    const corpus = [...(await c4Corpus()), ...c4Cases()];
    const bodies = new Set(corpus.map((c) => c.source.replace(FRONT_MATTER, '')));
    const model = learnSentenceModel([...bodies]);
    return [
      {
        name: 'c4',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
      },
    ];
  },
  v12: {
    jison: {
      ask: async (text: string) =>
        (await (await (lexer ??= loadJisonLexerOracle('c4'))).tokens(text)) ?? null,
    },
  },
} satisfies GrammarCapture;

/** v12's jison lexer on `item`'s source, as captured, for `lexingExclusion`. */
export const capturedLexer = (
  v12: GrammarV12,
  item: CorpusItem
): Pick<JisonLexerOracle, 'tokens'> => ({
  tokens: (source) => {
    if (source !== item.source) throw new Error(`no captured C4 tokens for ${item.id}'s text`);
    const tokens = v12.ask(item, 'jison') as JisonToken[] | null;
    return Promise.resolve(tokens ?? undefined);
  },
});
