/**
 * What timeline's language-service symbols specs (`service-symbols.spec.ts`) read of v12's DB, for the capture
 * (`symbols-capture.ts`, D863): `periods`, `sections` of its snapshot (`v12.ts`).
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { timelineV12Snapshot } from './v12.ts';
import type { TimelineSnapshot } from './v12.ts';

export type TimelineSymbols = Pick<TimelineSnapshot, 'periods' | 'sections'>;

export const symbolsCapture: SymbolsCapture<TimelineSymbols> = {
  types: ['timeline'],
  read(db) {
    const { periods, sections } = timelineV12Snapshot(db);
    return { periods, sections };
  },
};
