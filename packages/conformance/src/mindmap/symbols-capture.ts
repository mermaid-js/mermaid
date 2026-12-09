/**
 * What mindmap's language-service symbols specs (`service-symbols.spec.ts`) read of v12's DB, for the capture
 * (`symbols-capture.ts`, D863): `nodes` of its snapshot (`v12.ts`).
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { mindmapV12Snapshot } from './v12.ts';
import type { MindmapSnapshot } from './v12.ts';

export type MindmapSymbols = Pick<MindmapSnapshot, 'nodes'>;

export const symbolsCapture: SymbolsCapture<MindmapSymbols> = {
  types: ['mindmap'],
  read(db) {
    const { nodes } = mindmapV12Snapshot(db);
    return { nodes };
  },
};
