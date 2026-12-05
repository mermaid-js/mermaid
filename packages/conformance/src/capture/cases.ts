/**
 * Cases a spec writes itself (detection, preprocess), not corpus items, as capture lines (D863,
 * #1618). A case is a line `<prefix>/<hash>` of the capture of the type it is about, which the
 * case names (`cases.spec.ts` checks the names against the parity adapters' `v12Types`).
 */
import { inputHash } from '../divergences.ts';
import type { CorpusItem } from '../types.ts';
import type { CaptureKind, CaptureKinds } from './format.ts';
import { loadCapture } from './reader.ts';
import type { Capture } from './reader.ts';

/** A case of a spec. */
export interface Case {
  /** The capture the case is a line of: the type it is about. */
  type: string;
  text: string;
}

/** A case's text as a capture item: id `<prefix>/<hash>`, the hash of its text. */
export const caseItem = (prefix: string, text: string): CorpusItem => ({
  id: `${prefix}/${inputHash(text).slice('sha256:'.length)}`,
  source: text,
});

/** The items of `type`'s capture among `cases`, with ids `<prefix>/<hash>`. */
export const caseItems = (prefix: string, cases: Iterable<Case>, type: string): CorpusItem[] =>
  [...cases].filter((c) => c.type === type).map((c) => caseItem(prefix, c.text));

/**
 * A reader of `kind` for the cases of `prefix`: v12's result for a case, from its type's
 * capture. Throws `StaleCaptureError`, naming the command, for a case the capture lacks.
 */
export function caseReader<K extends CaptureKind>(
  prefix: string,
  kind: K
): (c: Case) => CaptureKinds[K] {
  const captures = new Map<string, Capture>();
  return ({ type, text }) => {
    let capture = captures.get(type);
    if (!capture) captures.set(type, (capture = loadCapture(type)));
    return capture.get(caseItem(prefix, text), kind);
  };
}
