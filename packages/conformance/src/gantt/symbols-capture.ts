/**
 * What gantt's language-service symbols specs (`service-symbols.spec.ts`) read of v12's DB, for the capture
 * (`symbols-capture.ts`, D863): `tasks` of its snapshot (`v12.ts`).
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { ganttV12Snapshot } from './v12.ts';
import type { GanttSnapshot } from './v12.ts';

export type GanttSymbols = Pick<GanttSnapshot, 'tasks'>;

export const symbolsCapture: SymbolsCapture<GanttSymbols> = {
  types: ['gantt'],
  read(db) {
    const { tasks } = ganttV12Snapshot(db);
    return { tasks };
  },
};
