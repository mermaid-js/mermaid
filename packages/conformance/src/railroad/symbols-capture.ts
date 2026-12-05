/**
 * What railroad's language-service symbols specs (`service-symbols.spec.ts`) read of v12's DB, for the capture
 * (`symbols-capture.ts`, D863): `rules` of its snapshot (`v12.ts`).
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { railroadV12Snapshot } from './v12.ts';
import type { RailroadSnapshot } from './v12.ts';

export type RailroadSymbols = Pick<RailroadSnapshot, 'rules'>;

export const symbolsCapture: SymbolsCapture<RailroadSymbols> = {
  types: ['railroad', 'railroadEbnf', 'railroadAbnf', 'railroadPeg'],
  read(db) {
    const { rules } = railroadV12Snapshot(db);
    return { rules };
  },
};
