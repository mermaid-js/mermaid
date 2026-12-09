import { describe, expect, it } from 'vitest';
import { parseFlowchart } from '@mermaid-js/diagram-flowchart/testing';
import { errorCorpusDocument, readV12Messages, v12Digest } from '../error-snapshot.ts';
import { FLOWCHART_ERRORS } from './error-corpus.ts';

const SNAPSHOT = './__snapshots__/flowchart-errors.md';

/** The digest of v12's messages in the snapshot, as the oracle's version (D873) gave them. */
const V12_DIGEST = 'sha256:7c9d0294704c5218';

/**
 * The error corpus snapshotted with v12's message next to v13's (DESIGN §11, R-ERR-2): every
 * source is rejected by both, and v13 points at a position with a snippet and caret. v12's
 * messages are the ones the checked-in snapshot holds (D863, #1616). The file snapshot is for
 * review.
 */
describe('flowchart error corpus', () => {
  const v12 = readV12Messages(new URL(SNAPSHOT, import.meta.url).pathname);

  it("holds v12's messages as the oracle's version gave them", () => {
    expect(v12Digest(v12)).toBe(V12_DIGEST);
  });

  it('is rejected by both, with v12 and v13 messages side by side', async () => {
    const parse = (source: string) => parseFlowchart(source).diagnostics;
    const document = errorCorpusDocument({
      title: 'Flowchart errors: v12 and v13',
      cases: FLOWCHART_ERRORS,
      v12,
      parse,
    });
    await expect(document).toMatchFileSnapshot(SNAPSHOT);
  });
});
