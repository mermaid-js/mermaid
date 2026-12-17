/**
 * Guards async work that a newer call replaces. `begin()` starts a run and returns a check
 * that is true only while that run is still the newest, so an older run that finishes late
 * does not overwrite the result of a newer one.
 */
export function latestOnly(): { begin: () => () => boolean } {
  let newest = 0;
  return {
    begin() {
      const mine = ++newest;
      return () => mine === newest;
    },
  };
}
