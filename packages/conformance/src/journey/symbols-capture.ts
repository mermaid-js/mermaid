/**
 * What journey's language-service symbols specs (`service-symbols.spec.ts`) read of v12's DB, for the capture
 * (`symbols-capture.ts`, D863): `actors`, `sections`, `tasks` of its snapshot (`v12.ts`).
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { journeyV12Snapshot } from './v12.ts';
import type { JourneySnapshot } from './v12.ts';

export type JourneySymbols = Pick<JourneySnapshot, 'actors' | 'sections' | 'tasks'>;

export const symbolsCapture: SymbolsCapture<JourneySymbols> = {
  types: ['journey'],
  read(db) {
    const { actors, sections, tasks } = journeyV12Snapshot(db);
    return { actors, sections, tasks };
  },
};
