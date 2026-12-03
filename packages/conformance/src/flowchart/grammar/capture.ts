/**
 * What the flowchart grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * differential's corpus (`./corpus.ts`), the sentences `sentences.spec.ts` generates and the
 * {@link REGRESSIONS} it checks on their own; v12's verdict with 12.3.0's LINK_ID rule in its
 * lexer (D621, `../d621.ts`); and v12's model of each regression it accepts.
 */
import { capturedParse } from '../../grammar-capture.ts';
import type { GrammarCapture } from '../../grammar-capture.ts';
import { loadJisonLexerOracle } from '../../jison/oracle.ts';
import type { Oracle } from '../../oracle.ts';
import { d621Oracle } from '../d621.ts';
import { flowchartV12Snapshot } from '../v12.ts';
import { flowchartCorpus } from './corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

/**
 * Sentences that once disagreed, checked on their own so that a corpus change (which moves
 * the generated sentences) cannot hide them again. v12's model is compared through the parity
 * bridge, which reads a shape-data label as #1368 does (#1432, #1548).
 */
export const REGRESSIONS: [id: string, text: string][] = [
  // #94 (seed 1716 once): shape data blocks written back to back, `A@{…}@{…}`.
  [
    '#94 repro',
    [
      'flowchart TB;A',
      '         svc-->F@{ shape: pill, label: Trapezoidal Pentagon""',
      'a  --> B{"`The **cat** in the hat`"}@{ --> proc --> P5["Shared design system and tokens"] --> I',
      'A[Two] x-.-x a2("`The dog in **the** hog.(1)',
      '  NL`");A[Validate]@{ shape: rect} --> b',
    ].join('\n'),
  ],
  ['#94 minimal', 'flowchart TB\nF@{ shape: rect }@{ shape: rect }'],
  ['#94 merged data', 'flowchart TB\nF@{ shape: rect, }@{ label: x }'],
  ['#94 in a chain', 'flowchart TB\nF@{ shape: rect, }@{ label: x } --> b'],
  ['#94 before &', 'flowchart TB\nF@{ shape: rect, }@{ label: x } & G'],
  ['#94 three blocks', 'flowchart TB\nF@{ shape: rect, }@{ label: x, }@{ icon: y }'],
  ['#94 blank between', 'flowchart TB\nF@{ shape: rect, }  @{ label: x }'],
];

const REGRESSION_TEXTS = new Set(REGRESSIONS.map(([, text]) => text));

export const grammarCapture = {
  corpus: flowchartCorpus,
  texts: [...REGRESSION_TEXTS],
  async sentences() {
    const corpus = await flowchartCorpus();
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'flowchart',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
        syntaxOnly: true,
      },
    ];
  },
  v12: {
    d621: {
      ask: async (text: string, oracle: Oracle) =>
        capturedParse(
          await d621Oracle(oracle, await loadJisonLexerOracle('flowchart')).parse(text)
        ),
    },
    model: {
      text: (source: string) => (REGRESSION_TEXTS.has(source) ? source : undefined),
      ask: async (text: string, oracle: Oracle) => {
        const v12 = await oracle.parse(text);
        return v12.accepted ? flowchartV12Snapshot(v12.db) : null;
      },
    },
  },
} satisfies GrammarCapture;
