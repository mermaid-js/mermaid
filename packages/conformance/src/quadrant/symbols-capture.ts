/**
 * What quadrant's language-service symbols specs (`service-symbols.spec.ts`) read of v12's DB, for the capture
 * (`symbols-capture.ts`, D863): `accDescr`, `classes`, `points` of its snapshot (`v12.ts`).
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { QUADRANT_V12_TYPES, quadrantV12Snapshot } from './v12.ts';
import type { QuadrantSnapshot } from './v12.ts';

export type QuadrantSymbols = Pick<QuadrantSnapshot, 'accDescr' | 'classes' | 'points'>;

export const symbolsCapture: SymbolsCapture<QuadrantSymbols> = {
  types: QUADRANT_V12_TYPES,
  read(db) {
    const { accDescr, classes, points } = quadrantV12Snapshot(db);
    return { accDescr, classes, points };
  },
};
