import { describe, expect, it } from 'vitest';
import { parseEr } from '@mermaid-js/diagram-er/testing';
import { errorCorpusDocument } from '../error-snapshot.ts';
import { ER_ERRORS } from './error-corpus.ts';

const SNAPSHOT = './__snapshots__/er-errors.md';

/**
 * The error corpus snapshotted with v13's messages (DESIGN §11, R-ERR-2, D658): every source is
 * rejected, and each error points at a position with a snippet and caret. The file snapshot is
 * the reference; a change to a message shows in its diff.
 */
describe('ER error corpus', () => {
  it('is rejected, with the messages of the snapshot', async () => {
    const parse = (source: string) => parseEr(source).diagnostics;
    const document = errorCorpusDocument({ title: 'ER errors', cases: ER_ERRORS, parse });
    await expect(document).toMatchFileSnapshot(SNAPSHOT);
  });
});
