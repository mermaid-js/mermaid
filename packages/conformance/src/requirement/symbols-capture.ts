/**
 * What requirement's language-service symbols specs (`service-symbols.spec.ts`) read of v12's DB, for the capture
 * (`symbols-capture.ts`, D863): `classes`, `elements`, `relations`, `requirements` of its snapshot (`v12.ts`).
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { requirementV12Snapshot } from './v12.ts';
import type { RequirementSnapshot } from './v12.ts';

export type RequirementSymbols = Pick<
  RequirementSnapshot,
  'classes' | 'elements' | 'relations' | 'requirements'
>;

export const symbolsCapture: SymbolsCapture<RequirementSymbols> = {
  types: ['requirement'],
  read(db) {
    const { classes, elements, relations, requirements } = requirementV12Snapshot(db);
    return { classes, elements, relations, requirements };
  },
};
