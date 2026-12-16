/**
 * What treemap's language-service symbols specs (`service-symbols.spec.ts`) read of v12's DB, for the capture
 * (`symbols-capture.ts`, D863): `accDescr`, `classes`, `roots` of its snapshot (`v12.ts`).
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { treemapV12Snapshot } from './v12.ts';
import type { TreemapSnapshot } from './v12.ts';

export type TreemapSymbols = Pick<TreemapSnapshot, 'accDescr' | 'classes' | 'roots'>;

export const symbolsCapture: SymbolsCapture<TreemapSymbols> = {
  types: ['treemap'],
  read(db) {
    const { accDescr, classes, roots } = treemapV12Snapshot(db);
    return { accDescr, classes, roots };
  },
};
