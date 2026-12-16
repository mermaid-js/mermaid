/**
 * What cynefin's capture holds for the model specs beyond its corpora (#1611,
 * `capture/sources.ts`): the mutants of `fuzz.spec.ts`.
 */
import type { ModelCapture } from '../capture/sources.ts';
import { cynefinMutants } from './fuzz.ts';

export const modelCapture: ModelCapture = { items: cynefinMutants };
