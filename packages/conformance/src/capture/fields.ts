import type { Setting } from './format.ts';

/**
 * A kind's result captured under settings (`format.ts`): the plain field, if any, and one field
 * per setting. A capturer (`capture.ts`) returns it in place of a plain result.
 */
export class Fields<V> {
  constructor(
    readonly plain: V | undefined,
    readonly settings: readonly (readonly [Setting, V])[]
  ) {}
}
