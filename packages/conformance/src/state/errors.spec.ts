import { describe, expect, it } from 'vitest';
import { parseState } from '@mermaid-js/diagram-state/testing';
import { errorCorpusDocument, readV12Messages, v12Digest } from '../error-snapshot.ts';
import { STATE_ERRORS } from './error-corpus.ts';

const SNAPSHOT = './__snapshots__/state-errors.md';

/** The digest of v12's messages in the snapshot, as 12.2.0 gave them. */
const V12_DIGEST = 'sha256:3002d9cd90cbf09b';

/**
 * The error corpus snapshotted with v12's message next to v13's (DESIGN §11, R-ERR-2): every
 * source is rejected by both, and v13 points at a position with a snippet and caret. v12's
 * messages are the ones the checked-in snapshot holds (D863, #1616). The file snapshot is for
 * review.
 */
describe('state error corpus', () => {
  const v12 = readV12Messages(new URL(SNAPSHOT, import.meta.url).pathname);

  it("holds v12's messages as 12.2.0 gave them", () => {
    expect(v12Digest(v12)).toBe(V12_DIGEST);
  });

  it('is rejected by both, with v12 and v13 messages side by side', async () => {
    const parse = (source: string) => parseState(source).diagnostics;
    const document = errorCorpusDocument({
      title: 'State errors: v12 and v13',
      cases: STATE_ERRORS,
      v12,
      parse,
    });
    await expect(document).toMatchFileSnapshot(SNAPSHOT);
  });
});
