# Stage preludes

A file here, named after a stage file of `packages/layout-tala/src/engine/stages/` (`bin-pack.ts` for `BinPack`), tells the stage harness what that stage needs before it runs on the oracle's state. `stages.spec.ts` finds it by its name. See [the harness section](../../README.md#the-stage-harness) of the README.

```ts
import type { StagePrelude } from '../stage-case.ts';

/** BinPack reads the cell size that Rescale leaves, which graph JSON does not hold. */
export const needs: StagePrelude['needs'] = ['Rescale'];
```

A stage ticket adds the file for its own stage and edits no other.
