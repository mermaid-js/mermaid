/**
 * What gitgraph's language-service symbols specs (`service-symbols.spec.ts`) read of v12's DB, for the capture
 * (`symbols-capture.ts`, D863): `accDescr`, `branches`, `commits` of its snapshot (`v12.ts`).
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { gitGraphV12Snapshot } from './v12.ts';
import type { GitSnapshot } from './v12.ts';

export type GitGraphSymbols = Pick<GitSnapshot, 'accDescr' | 'branches' | 'commits'>;

export const symbolsCapture: SymbolsCapture<GitGraphSymbols> = {
  types: ['gitGraph'],
  read(db) {
    const { accDescr, branches, commits } = gitGraphV12Snapshot(db);
    return { accDescr, branches, commits };
  },
};
