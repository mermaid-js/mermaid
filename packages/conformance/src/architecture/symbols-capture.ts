/**
 * What architecture's language-service symbols specs (`service-symbols.spec.ts`) read of v12's DB, for the capture
 * (`symbols-capture.ts`, D863): `alignments`, `edges`, `groups`, `junctions`, `services` of its snapshot (`v12.ts`).
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { ARCHITECTURE_V12_TYPES, architectureV12Snapshot } from './v12.ts';
import type { ArchitectureSnapshot } from './v12.ts';

export type ArchitectureSymbols = Pick<
  ArchitectureSnapshot,
  'alignments' | 'edges' | 'groups' | 'junctions' | 'services'
>;

export const symbolsCapture: SymbolsCapture<ArchitectureSymbols> = {
  types: ARCHITECTURE_V12_TYPES,
  read(db) {
    const { alignments, edges, groups, junctions, services } = architectureV12Snapshot(db);
    return { alignments, edges, groups, junctions, services };
  },
};
