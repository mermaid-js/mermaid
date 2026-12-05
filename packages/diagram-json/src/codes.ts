/** The JSON diagram's diagnostic codes (spec #1519, D793). */

/** The JSON document is not valid RFC 8259 JSON: an error, whose range is the first problem. */
export const JSON_PARSE = 'JSON_PARSE';

/** An object has a key twice: a warning at the later key; both rows are kept (D793). */
export const JSON_DUPLICATE_KEY = 'JSON_DUPLICATE_KEY';

/** A `class` or `style` path names no value: a warning, and the path is ignored (#1525). */
export const JSON_PATH_UNKNOWN = 'JSON_PATH_UNKNOWN';

/** `$@{ view: collapsed }`: the root has no row to show a fold, so it cannot fold (D831). */
export const JSON_FOLD_ROOT = 'JSON_FOLD_ROOT';
