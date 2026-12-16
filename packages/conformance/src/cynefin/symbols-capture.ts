/**
 * What cynefin's language-service symbols specs (`service-symbols.spec.ts`) read of v12's DB, for the capture
 * (`symbols-capture.ts`, D863): `accDescr`, `domains` of its snapshot (`v12.ts`).
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { CYNEFIN_V12_TYPES, cynefinV12Snapshot } from './v12.ts';
import type { CynefinSnapshot } from './v12.ts';

export type CynefinSymbols = Pick<CynefinSnapshot, 'accDescr' | 'domains'>;

export const symbolsCapture: SymbolsCapture<CynefinSymbols> = {
  types: CYNEFIN_V12_TYPES,
  read(db) {
    const { accDescr, domains } = cynefinV12Snapshot(db);
    return { accDescr, domains };
  },
};
