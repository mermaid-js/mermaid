// Mermaid's own code, under the MIT License: see the NOTICE file.

// Go's sorts, bit for bit (ties included): `slices` and `sort` (the pattern-defeating quicksort,
// the stable sort, the binary search) and `cmp`. Go's runtime, as `go-math/` and `go-rand/`
// are: every folder may import it. d2's own `lib/xsort`, three wrappers over these, is `xsort/`.

export { pdqsort } from './pdqsort.ts';
export type { Less } from './pdqsort.ts';
export { search, searchFloat64s } from './search.ts';
export { cmpLess, compareNumbers, sortFloat64s, sortSlice, sortSliceStable } from './sort.ts';
export { stable } from './stable.ts';
