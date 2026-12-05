/**
 * What radar's language-service symbols specs (`service-symbols.spec.ts`) read of v12's DB, for the capture
 * (`symbols-capture.ts`, D863): `accDescr`, `axes`, `curves` of its snapshot (`v12.ts`).
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { radarV12Snapshot } from './v12.ts';
import type { RadarSnapshot } from './v12.ts';

export type RadarSymbols = Pick<RadarSnapshot, 'accDescr' | 'axes' | 'curves'>;

export const symbolsCapture: SymbolsCapture<RadarSymbols> = {
  types: ['radar'],
  read(db) {
    const { accDescr, axes, curves } = radarV12Snapshot(db);
    return { accDescr, axes, curves };
  },
};
