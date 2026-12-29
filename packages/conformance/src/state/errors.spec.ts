import { describe, expect, it } from 'vitest';
import { parseState } from '@mermaid-js/diagram-state/testing';
import { errorCorpusDocument } from '../error-snapshot.ts';
import { STATE_ERRORS } from './error-corpus.ts';

const SNAPSHOT = './__snapshots__/state-errors.md';

/**
 * The error corpus snapshotted with v13's messages (DESIGN §11, R-ERR-2, D658): every source is
 * rejected, and each error points at a position with a snippet and caret. The file snapshot is
 * the reference; a change to a message shows in its diff.
 */
describe('state error corpus', () => {
  it('is rejected, with the messages of the snapshot', async () => {
    const parse = (source: string) => parseState(source).diagnostics;
    const document = errorCorpusDocument({ title: 'State errors', cases: STATE_ERRORS, parse });
    await expect(document).toMatchFileSnapshot(SNAPSHOT);
  });
});
