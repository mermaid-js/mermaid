/**
 * Wraps a loader so that it runs once and every caller shares the result.
 *
 * A failed load is forgotten: the next call tries again. Without that, one dropped chunk
 * request (a flaky network, a deploy that replaced the hashed file) would leave every
 * diagram and editor on the page broken until a reload.
 */
export const lazyOnce = <T>(load: () => Promise<T>): (() => Promise<T>) => {
  let pending: Promise<T> | undefined;
  return () => {
    if (!pending) {
      const attempt = load();
      pending = attempt;
      attempt.catch(() => {
        // A later attempt may already have replaced this one.
        if (pending === attempt) {
          pending = undefined;
        }
      });
    }
    return pending;
  };
};
