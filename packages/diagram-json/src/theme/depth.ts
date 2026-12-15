/**
 * How many depths have a header fill and a border of their own (D795): `jsonHeaderBkg<n>` and
 * `jsonBorder<n>` for `n` below this, one per slot of the shared palettes, which hold twelve
 * (D258). A deeper box starts again at the first.
 */
export const DEPTH_SLOTS = 12;
