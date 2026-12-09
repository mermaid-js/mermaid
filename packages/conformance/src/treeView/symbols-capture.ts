/**
 * What treeView's language-service symbols specs (`service-symbols.spec.ts`) read of v12's DB, for the capture
 * (`symbols-capture.ts`, D863): `accDescr`, `rows` of its snapshot (`v12.ts`).
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { TREEVIEW_V12_TYPES, treeViewV12Snapshot } from './v12.ts';
import type { TreeViewSnapshot } from './v12.ts';

export type TreeViewSymbols = Pick<TreeViewSnapshot, 'accDescr' | 'rows'>;

export const symbolsCapture: SymbolsCapture<TreeViewSymbols> = {
  types: TREEVIEW_V12_TYPES,
  read(db) {
    const { accDescr, rows } = treeViewV12Snapshot(db);
    return { accDescr, rows };
  },
};
