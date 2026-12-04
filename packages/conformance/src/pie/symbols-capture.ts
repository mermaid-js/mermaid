/**
 * What pie's language-service symbols spec (`service-symbols.spec.ts`) reads of v12's DB, for
 * the capture (`symbols-capture.ts`): its section labels and its `accDescr`.
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { PIE_V12_TYPES, pieV12Snapshot } from './v12.ts';
import type { PieSnapshot } from './v12.ts';

export type PieSymbols = Pick<PieSnapshot, 'sections' | 'accDescr'>;

export const symbolsCapture: SymbolsCapture<PieSymbols> = {
  types: PIE_V12_TYPES,
  read(db) {
    const { sections, accDescr } = pieV12Snapshot(db);
    return { sections, accDescr };
  },
};
