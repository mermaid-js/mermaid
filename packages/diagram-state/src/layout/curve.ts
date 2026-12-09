// State's default edge curve (D733, D892). It lives in code: the config schema gives `state.curve` and
// the global `curve` no default, so an unset key is `undefined` and the global one can apply
// under it. A spec pins the fallback.
import type { CurveKind } from '@mermaid-js/shared/svg/route';

/** The curve a state transition is drawn with when neither `state.curve` nor `curve` is set. */
export const STATE_CURVE = 'rounded' satisfies CurveKind;
