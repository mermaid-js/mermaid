// cspell:words xitle
/**
 * The railroad corpora (#526): the e2e fixtures and the harvested v12 spec strings, and the
 * gates' set, which adds the hand-written cases of `corpus/railroad-cases.json` (the spec's
 * quirks and rejected inputs, line separators), the recovery set of
 * `corpus/railroad-recovery.json` and a CRLF and a commented copy of every source.
 * One corpus holds all four notations (D511); {@link notationOf} routes each source.
 */
import { preprocess } from '@mermaid-js/core/preprocess';
import { RailroadTokenKind as T, railroadTokens } from '@mermaid-js/diagram-railroad/testing';
import type { RailroadNotation } from '@mermaid-js/diagram-railroad/testing';
import { corpusJson, fixturesAndSpecs } from '../corpus.ts';
import { commented } from '../sequence/corpus.ts';
import type { CorpusItem } from '../types.ts';

/** The railroad corpus: the e2e fixtures and the harvested v12 spec strings. */
export const railroadCorpus = (): Promise<CorpusItem[]> => fixturesAndSpecs('railroad');

/** The hand-written cases: the spec's quirks and rejected inputs, and the rules' corners. */
export const railroadCases = (): CorpusItem[] => corpusJson('railroad-cases.json');

/** The recovery set (#610): documents with planted errors, per notation (`recovery.spec.ts`). */
export function railroadRecovery(): CorpusItem[] {
  return corpusJson('railroad-recovery.json').map(({ id, source }) => ({
    id,
    source,
  }));
}

/** A gate corpus item: a source as written, or a generated copy of one (`variant`). */
export interface GateItem extends CorpusItem {
  variant?: 'CRLF' | 'commented';
}

/** The corpus, the cases, the recovery set, and a CRLF and a commented copy of each. */
export async function railroadGateCorpus(): Promise<GateItem[]> {
  const all = [...(await railroadCorpus()), ...railroadCases(), ...railroadRecovery()];
  return [
    ...all,
    ...all.map((item) => ({
      id: `${item.id} (CRLF)`,
      source: item.source.replace(/\n/g, '\r\n'),
      variant: 'CRLF' as const,
    })),
    ...all.map((item) => ({
      id: `${item.id} (commented)`,
      source: commented(item.source),
      variant: 'commented' as const,
    })),
  ];
}

/** v12's detectors, in its registration order (`railroadDetector.ts`, `ebnfDetector.ts`, …). */
const DETECTORS: readonly (readonly [RailroadNotation, RegExp])[] = [
  ['railroad', /^railroad-beta/i],
  ['railroadEbnf', /^railroad-ebnf-beta/i],
  ['railroadAbnf', /^railroad-abnf-beta/i],
  ['railroadPeg', /^railroad-peg-beta/i],
];

/**
 * The notation v12 reads `source` as, by its detectors (case-insensitive, no boundary) on the
 * body as core's preprocess finds it (after front matter), past blanks, comment lines and
 * directives; undefined when none matches. The gates check that v12 agrees: a routed source
 * reaches that notation's parser, and an unrouted one reaches none.
 */
export function notationOf(source: string): RailroadNotation | undefined {
  let text = source.slice(preprocess(source).bodyStart);
  for (;;) {
    const next = text.replace(/^\s+/, '').replace(/^%%\{[\s\S]*?\}%%|^%%[^\n]*/, '');
    if (next === text) break;
    text = next;
  }
  return DETECTORS.find(([, re]) => re.test(text))?.[0];
}

/** The tokens that start the rules: a rule's `=`, EBNF's `::=` and PEG's `<-`. */
const RULES_START: readonly number[] = [T.Equals, T.Define, T.Arrow];

/**
 * Whether v12's lexer reads a `title` line in `source` after the first `=` (`::=`, `<-`), where
 * v13 and the grammar files read `title` as a name (D967). v12 rejects every such text: no
 * `title` line can follow a rule's `=`.
 */
export function titleInRules(notation: RailroadNotation, source: string): boolean {
  let rules = false;
  for (const { kind } of railroadTokens(notation, source)) {
    if (rules && kind === T.Title) return true;
    if (RULES_START.includes(kind)) rules = true;
  }
  return false;
}

/**
 * `source` with each `title` line v12 reads after the first `=` starting `xitle` instead, which
 * v12 reads as a name, as v13 reads `title` there (D967); undefined unless
 * {@link titleInRules}. Where v12 accepts this text, the `title` reading alone is why it
 * rejected `source`: the gates that compare with v12 take that difference, and no other, as
 * D967's.
 */
export function titlesAsNames(notation: RailroadNotation, source: string): string | undefined {
  if (!titleInRules(notation, source)) return undefined;
  let text = source;
  // One `title` at a time: a `title` line can hold the next `title` (`a = title | titles ;`).
  while (titleInRules(notation, text)) {
    const tokens = railroadTokens(notation, text);
    const start = tokens.findIndex((t) => RULES_START.includes(t.kind));
    const at = tokens.find((t, j) => j > start && t.kind === T.Title)?.range.start ?? -1;
    if (!text.startsWith('title', at)) return undefined;
    text = `${text.slice(0, at)}x${text.slice(at + 1)}`;
  }
  return text;
}
