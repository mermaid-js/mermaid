/**
 * What agentflow's capture holds for the model specs beyond its corpora (#1611,
 * `capture/sources.ts`): the sources of `differences.spec.ts`.
 */
import type { ModelCapture } from '../capture/sources.ts';
import { DIFFERENCES, differenceItem } from './differences.ts';

export const modelCapture: ModelCapture = {
  items: () => Promise.resolve(DIFFERENCES.map(({ source }) => differenceItem(source))),
};
