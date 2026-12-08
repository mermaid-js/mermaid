import { describe, expect, it } from 'vitest';
import { parseEr } from '@mermaid-js/diagram-er/testing';
import { errorCorpusDocument, readV12Messages, v12Digest } from '../error-snapshot.ts';
import { ER_ERRORS } from './error-corpus.ts';

const SNAPSHOT = './__snapshots__/er-errors.md';

/** The digest of v12's messages in the snapshot, as 12.2.0 gave them. */
const V12_DIGEST = 'sha256:b1a0025f0e2b387b';

/**
 * The error corpus snapshotted with v12's message next to v13's (DESIGN §11, R-ERR-2): every
 * source is rejected by both, and v13 points at a position with a snippet and caret. v12's
 * messages are the ones the checked-in snapshot holds (D863, #1616). The file snapshot is for
 * review.
 */
describe('ER error corpus', () => {
  const v12 = readV12Messages(new URL(SNAPSHOT, import.meta.url).pathname);

  it("holds v12's messages as 12.2.0 gave them", () => {
    expect(v12Digest(v12)).toBe(V12_DIGEST);
  });

  it('is rejected by both, with v12 and v13 messages side by side', async () => {
    const parse = (source: string) => parseEr(source).diagnostics;
    const document = errorCorpusDocument({
      title: 'ER errors: v12 and v13',
      cases: ER_ERRORS,
      v12,
      parse,
    });
    await expect(document).toMatchFileSnapshot(SNAPSHOT);
  });
});
