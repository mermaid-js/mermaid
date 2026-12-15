/**
 * The arithmetic of the race results. A browser with a coarse timer can report a median of
 * 0 ms for a fast render, so nothing here divides by a measured time without checking it.
 */

/** How many times faster v13 was, or `undefined` when the timer was too coarse to say. */
export const measuredSpeedup = (v12Median: number, v13Median: number): number | undefined => {
  const ratio = v12Median / v13Median;
  return v13Median > 0 && Number.isFinite(ratio) ? ratio : undefined;
};

/** The share of the common scale a bar takes: the slower version fills it. */
export const barShare = (median: number, v12Median: number, v13Median: number): number => {
  const longest = Math.max(v12Median, v13Median);
  return longest > 0 ? median / longest : 0;
};
