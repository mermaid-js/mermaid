/**
 * What flowchart's language-service symbols specs (`service-symbols.spec.ts` and `symbols.spec.ts`) read of v12's DB, for the capture
 * (`symbols-capture.ts`, D863): `classes`, `subGraphs`, `vertices` of its snapshot (`v12.ts`).
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { flowchartV12Snapshot } from './v12.ts';
import type { FlowSnapshot } from './v12.ts';

export type FlowchartSymbols = Pick<FlowSnapshot, 'classes' | 'subGraphs' | 'vertices'>;

export const symbolsCapture: SymbolsCapture<FlowchartSymbols> = {
  types: (type) => type.startsWith('flowchart'),
  read(db) {
    const { classes, subGraphs, vertices } = flowchartV12Snapshot(db);
    return { classes, subGraphs, vertices };
  },
};
