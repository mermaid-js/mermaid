/**
 * What er's language-service symbols specs (`service-symbols.spec.ts`) read of v12's DB, for the capture
 * (`symbols-capture.ts`, D863): `classes`, `entities`, `subgraphs` of its snapshot (`v12.ts`).
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { erV12Snapshot } from './v12.ts';
import type { ErSnapshot } from './v12.ts';

export type ErSymbols = Pick<ErSnapshot, 'classes' | 'entities' | 'subgraphs'>;

export const symbolsCapture: SymbolsCapture<ErSymbols> = {
  types: ['er'],
  read(db) {
    const { classes, entities, subgraphs } = erV12Snapshot(db);
    return { classes, entities, subgraphs };
  },
};
