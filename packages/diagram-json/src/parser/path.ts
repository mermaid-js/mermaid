/**
 * Paths (D793): how a value is named, written the way a box header shows it. `$` is the
 * document, `fruits[0].details` goes through a key, an index and a key, and a key that is not an
 * identifier is written `["first name"]`, in double quotes with JSON string escapes.
 */

/** The document's path. */
export const ROOT_PATH = '$';

/** A key a path writes bare, after a `.`. */
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** The path of key `key` of the object at `parent`. */
export function keyPath(parent: string, key: string): string {
  const base = parent === ROOT_PATH ? '' : parent;
  if (!IDENTIFIER.test(key)) return `${base}[${JSON.stringify(key)}]`;
  return base === '' ? key : `${base}.${key}`;
}

/** The path of item `index` of the array at `parent`. */
export function indexPath(parent: string, index: number): string {
  return `${parent}[${index}]`;
}
