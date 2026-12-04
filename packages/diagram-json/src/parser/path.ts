/**
 * Paths (D793): how a value is named, written the way a box header shows it. `$` is the
 * document, `fruits[0].details` goes through a key, an index and a key, and a key that is not an
 * identifier is written `["first name"]`, in double quotes with JSON string escapes.
 */
import { readString, type TextProblem } from './text.ts';

/** The document's path. */
export const ROOT_PATH = '$';

/** A key a path writes bare, after a `.`. */
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** The path of key `key` of the object at `parent`. */
export function keyPath(parent: string, key: string): string {
  const base = parent === ROOT_PATH ? '' : parent;
  // A top-level key `$` is quoted, or its path would be the document's.
  if (!IDENTIFIER.test(key) || (base === '' && key === ROOT_PATH)) {
    return `${base}[${JSON.stringify(key)}]`;
  }
  return base === '' ? key : `${base}.${key}`;
}

/** The path of item `index` of the array at `parent`. */
export function indexPath(parent: string, index: number): string {
  return `${parent}[${index}]`;
}

const BARE = /[A-Za-z_$][A-Za-z0-9_$]*/y;
const INDEX = /(?:0|[1-9][0-9]*)\]/y;
const BAD_PATH =
  'this is not a path; write it as the headers do: `key`, `key[0].other`, `["a key"]` or `$` for the document';

/** The end of the bare key at `at`, or -1 when none starts there. */
function bareEnd(text: string, at: number): number {
  BARE.lastIndex = at;
  return BARE.test(text) ? BARE.lastIndex : -1;
}

/** The end of the quoted key that opens at `at`, after its closing quote, or -1. */
function quotedEnd(text: string, at: number): number {
  for (let j = at + 1; j < text.length; j++) {
    const c = text.charAt(j);
    if (c === '"') return j + 1;
    if (c === '\\') j++;
  }
  return -1;
}

/** A path segment read: the path so far and where the next segment starts. */
interface Step {
  readonly path: string;
  readonly end: number;
}

/** The segment at `i` (`.key`, `[0]` or `["key"]`) after `path`, or its problem. */
function segment(text: string, i: number, path: string): Step | TextProblem {
  const bad = { at: i, length: text.length - i, message: BAD_PATH };
  if (text[i] === '.') {
    const end = bareEnd(text, i + 1);
    return end < 0 ? bad : { path: keyPath(path, text.slice(i + 1, end)), end };
  }
  if (text[i] !== '[') return bad;
  if (text[i + 1] === '"') {
    const end = quotedEnd(text, i + 1);
    if (end < 0 || text[end] !== ']') return bad;
    const key = readString(text.slice(i + 1, end));
    if (typeof key !== 'string') return { ...key, at: key.at + i + 1 };
    return { path: keyPath(path, key), end: end + 1 };
  }
  INDEX.lastIndex = i + 1;
  if (!INDEX.test(text)) return bad;
  const index = Number(text.slice(i + 1, INDEX.lastIndex - 1));
  return { path: indexPath(path, index), end: INDEX.lastIndex };
}

/**
 * The path `text` names, as the model writes it (D793), or its first problem: `$` alone, or
 * followed by `.key` or `[…]`, is the document; a path that starts with a key or `[…]` starts
 * at the document. A quoted key is decoded, so `["first\u0020name"]` is `["first name"]` and
 * `["fruits"]` is `fruits`.
 */
export function readPath(text: string): string | TextProblem {
  let step: Step = { path: ROOT_PATH, end: 0 };
  if (text.startsWith('$') && (text.length === 1 || text[1] === '.' || text[1] === '[')) {
    step = { path: ROOT_PATH, end: 1 };
  } else if (!text.startsWith('[')) {
    const end = bareEnd(text, 0);
    if (end < 0) return { at: 0, length: text.length, message: BAD_PATH };
    step = { path: keyPath(ROOT_PATH, text.slice(0, end)), end };
  }
  while (step.end < text.length) {
    const next = segment(text, step.end, step.path);
    if (!('path' in next)) return next;
    step = next;
  }
  return step.path;
}
