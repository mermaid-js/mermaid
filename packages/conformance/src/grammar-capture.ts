/**
 * v12's side of the grammar specs (`<type>/grammar/differential.spec.ts` and
 * `sentences.spec.ts`), read from the capture (D863, #1609) instead of a live `mermaid@12`.
 *
 * - The differential compares the type's corpus: v12's verdict on each item is its capture line's
 *   `parse`.
 * - The sentences spec compares generated sentences: each is a capture line of its own, id
 *   `sentence/<hash>` ({@link sentenceItem}). The capture command generates them with
 *   {@link generatedSentences} from the runs the type's `grammar/capture.ts` describes, the runs
 *   the spec checks, so a corpus change that moves the sentences leaves them uncaptured, and the
 *   spec and `capture/captured.spec.ts` fail as stale until `pnpm capture:v12 <type>` runs.
 * - What a type asks v12 beyond its parse (a parse under replaced lexer rules, of a text derived
 *   from the source, its jison tokens) is the type's {@link V12Asks}, captured in the line's
 *   `grammar` field (`capture/format.ts`) and read with {@link GrammarV12.ask}.
 *
 * Loads no v12: the command passes the oracle in.
 */
import { buildGenerator } from '@mermaid-js/gen-grammar';
import type { ReferenceParser, SentenceModel } from '@mermaid-js/gen-grammar';
import {
  loadCapture,
  StaleCaptureError,
  captureCommand,
  CAPTURED_V12_DIR,
} from './capture/reader.ts';
import type { CapturedGrammar, CapturedParse } from './capture/format.ts';
import { inputHash } from './divergences.ts';
import type { Oracle, OracleResult } from './oracle.ts';
import type { CorpusItem } from './types.ts';

/** One side's verdict on a sentence. */
export interface SentenceVerdict {
  accepted: boolean;
  /** The AST shape, when accepted; compared as JSON. */
  ast: unknown;
  /** The text was refused for a reason beyond its syntax (see `syntaxOnly`). */
  semanticError?: boolean;
}

/** One run of the sentence differential, without v12's side (`grammar-sentences.ts`). */
export interface SentenceRun {
  /** The type's name, which starts the run's log line. */
  name: string;
  /** The reference parser built from the grammar; the sentences are its derivations. */
  parser: ReferenceParser;
  /** The rule weights and token texts learnt from the corpus. */
  model: SentenceModel;
  /** Accept/reject and AST shape by the grammar. */
  reference(text: string): SentenceVerdict;
  /** Accept/reject and AST shape by the hand-written parser. */
  handWritten(text: string): SentenceVerdict;
  /** Leave a sentence out before any verdict. */
  skip?: (text: string) => boolean;
  /**
   * Skip a sentence the hand-written parser refused beyond its syntax (`semanticError`): such
   * a refusal rejects the text anyway and may cut its statement short, so only the syntax is
   * compared.
   */
  syntaxOnly?: boolean;
  /** Sentences per run (default 3000); seeds are 1…N, so a failure names a reproducible seed. */
  sentences?: number;
  /**
   * The share of the sentences the grammar must accept (default a half), or the test only
   * checks rejections.
   */
  minAccepted?: number;
}

/** The sentences of `run`, by seed, without those it skips. */
export function* generatedSentences(run: SentenceRun): Generator<{ seed: number; text: string }> {
  const total = run.sentences ?? 3000;
  const generator = buildGenerator(run.parser, run.model);
  for (let seed = 1; seed <= total; seed++) {
    const { text } = generator.generate({ seed });
    if (run.skip?.(text) !== true) yield { seed, text };
  }
}

/** A generated sentence as a capture item: id `sentence/<hash>`, the hash of its text. */
export const sentenceItem = (text: string): CorpusItem => ({
  id: `sentence/${inputHash(text).slice('sha256:'.length)}`,
  source: text,
});

/** One question a type's grammar specs ask v12 about a source, beyond its parse. */
export interface V12Ask {
  /**
   * The text v12 is asked about, derived from the source; the source itself when left out.
   * Undefined where the question does not apply to this source.
   */
  text?(source: string): string | undefined;
  /** What v12 is asked about the text, as plain JSON; its parse when left out. */
  ask?(text: string, oracle: Oracle): Promise<unknown>;
}

/** A type's questions, by name: the keys of its lines' `grammar` field. */
export type V12Asks = Readonly<Record<string, V12Ask>>;

/** What a type's `grammar/capture.ts` exports as `grammarCapture`. */
export interface GrammarCapture {
  /** The differential's corpus, where the parity and gate corpora do not hold it all. */
  corpus?(): Promise<CorpusItem[]>;
  /** The sentence runs the sentences spec checks. */
  sentences?(): Promise<SentenceRun[]>;
  /** Sentences the spec checks on their own, beside the generated ones. */
  texts?: readonly string[];
  /** What the specs ask v12 beyond its parse. */
  v12?: V12Asks;
}

/** Every item the type's grammar specs compare with v12: its corpus and its sentences. */
export async function grammarItems(capture: GrammarCapture): Promise<CorpusItem[]> {
  const items = [...((await capture.corpus?.()) ?? [])];
  for (const text of capture.texts ?? []) items.push(sentenceItem(text));
  for (const run of (await capture.sentences?.()) ?? [])
    for (const { text } of generatedSentences(run)) items.push(sentenceItem(text));
  return items;
}

/** v12's parse as the capture stores it, without the DB. */
export const capturedParse = (result: OracleResult): CapturedParse =>
  result.accepted
    ? { accepted: true, diagramType: result.diagramType }
    : { accepted: false, error: result.error };

/**
 * The `grammar` field of `item`'s line: each of `asks` that applies, but a plain parse of the
 * source itself (that is `parse`). Null when none is left.
 */
export async function captureGrammar(
  item: CorpusItem,
  oracle: Oracle,
  asks: V12Asks
): Promise<CapturedGrammar> {
  const out: Record<string, unknown> = {};
  for (const [name, question] of Object.entries(asks)) {
    const text = question.text ? question.text(item.source) : item.source;
    if (text === undefined || (text === item.source && !question.ask)) continue;
    const result = question.ask
      ? await question.ask(text, oracle)
      : capturedParse(await oracle.parse(text));
    out[name] = text === item.source ? result : { of: inputHash(text), result };
  }
  return Object.keys(out).length === 0 ? null : out;
}

/** v12's answers to a type's grammar specs, from its capture. Every read can throw stale. */
export interface GrammarV12 {
  /** v12's parse of the item's source. */
  parse(item: CorpusItem): CapturedParse;
  /** v12's parse of a generated sentence. */
  sentence(text: string): CapturedParse;
  /** v12's answer to the type's ask `name` about the item's source. */
  ask(item: CorpusItem, name: string): unknown;
  /** {@link ask} for an ask whose answer is a parse (one without its own `ask`). */
  verdict(item: CorpusItem, name: string): CapturedParse;
}

/** `type`'s grammar answers, with its `asks`, from `captured/v12/` unless `dir` says. */
export function grammarV12(
  type: string,
  asks: V12Asks = {},
  { dir = CAPTURED_V12_DIR } = {}
): GrammarV12 {
  const capture = loadCapture(type, { dir });
  const run = `run \`${captureCommand(type)}\` in packages/conformance`;
  const parse = (item: CorpusItem): CapturedParse => capture.get(item, 'parse');
  const v12: GrammarV12 = {
    parse,
    sentence: (text) => parse(sentenceItem(text)),
    verdict: (item, name) => v12.ask(item, name) as CapturedParse,
    ask(item, name) {
      const question = asks[name];
      if (!question) throw new Error(`${type}: no ask "${name}"`);
      const text = question.text ? question.text(item.source) : item.source;
      if (text === undefined) throw new Error(`${type}: "${name}" does not apply to "${item.id}"`);
      if (text === item.source && !question.ask) return parse(item);
      const entry = capture.get(item, 'grammar')?.[name];
      if (entry === undefined)
        throw new StaleCaptureError(`"${item.id}" has no "${name}" in its grammar capture: ${run}`);
      if (text === item.source) return entry;
      const { of, result } = entry as { of?: string; result?: unknown };
      if (of !== inputHash(text))
        throw new StaleCaptureError(
          `"${item.id}": "${name}" was captured of another text (${of}, now ${inputHash(text)}): ${run}`
        );
      return result;
    },
  };
  return v12;
}
