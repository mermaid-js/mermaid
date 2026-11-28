// D2's `lib/xsort` and the Go sorts it stands for, bit for bit (ties included).

export { bitLength, pdqsort } from './pdqsort.ts';
export type { Less } from './pdqsort.ts';
export { search, searchFloat64s } from './search.ts';
export { stable } from './stable.ts';
export {
  compareNumbers,
  sortFloat64s,
  sortFunc,
  sortOrdered,
  sortSlice,
  sortSliceStable,
  sortStableFunc,
} from './xsort.ts';
