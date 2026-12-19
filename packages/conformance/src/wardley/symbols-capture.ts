/**
 * What wardley's language-service symbols specs (`service-symbols.spec.ts`) read of v12's DB, for the capture
 * (`symbols-capture.ts`, D863): `accDescr`, `links`, `nodes` of its snapshot (`v12.ts`).
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { wardleyV12Snapshot } from './v12.ts';
import type { WardleySnapshot } from './v12.ts';

export type WardleySymbols = Pick<WardleySnapshot, 'accDescr' | 'links' | 'nodes'>;

export const symbolsCapture: SymbolsCapture<WardleySymbols> = {
  types: ['wardley'],
  read(db) {
    const { accDescr, links, nodes } = wardleyV12Snapshot(db);
    return { accDescr, links, nodes };
  },
};
