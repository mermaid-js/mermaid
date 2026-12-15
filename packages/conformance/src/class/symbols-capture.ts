/**
 * What class's language-service symbols specs (`service-symbols.spec.ts`) read of v12's DB, for the capture
 * (`symbols-capture.ts`, D863): `classes`, `namespaces`, `styleClasses` of its snapshot (`v12.ts`).
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { classAdapter } from './v13.ts';
import { CLASS_V12_TYPES, classV12Snapshot } from './v12.ts';
import type { ClassSnapshot } from './v12.ts';

export type ClassSymbols = Pick<ClassSnapshot, 'classes' | 'namespaces' | 'styleClasses'>;

export const symbolsCapture: SymbolsCapture<ClassSymbols> = {
  types: CLASS_V12_TYPES,
  config: () => classAdapter.v12Config,
  read(db) {
    const { classes, namespaces, styleClasses } = classV12Snapshot(db);
    return { classes, namespaces, styleClasses };
  },
};
