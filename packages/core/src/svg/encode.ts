/**
 * Turning one attribute value into its unescaped string form. Both writer backings and the
 * `SvgTree` view call this, so they agree byte for byte.
 */
import {
  GRADIENT_ATTRS,
  HREF_TAGS,
  isAllowedAttr,
  PLAIN_ATTRS,
  WRITABLE_TAGS,
} from './allowlist.ts';
import { num } from './escape.ts';

/**
 * `names` as a record without a prototype: exactly those strings read as `true`, and no name a
 * prototype would give (`constructor`, `__proto__`, `toString`) reads as anything. Taken once; a
 * later change to `names` does not reach it.
 */
export function recordOf(names: Iterable<string>): Readonly<Record<string, true | undefined>> {
  const r = Object.create(null) as Record<string, true | undefined>;
  for (const n of names) r[n] = true;
  return r;
}

/** `WRITABLE_TAGS`, for a check with one property load. */
const WRITABLE = recordOf(WRITABLE_TAGS);

export function checkTag(tag: string): void {
  // Only a string: a key is converted to one, so `['g']` would read as `g`.
  if (typeof tag !== 'string' || !WRITABLE[tag])
    throw new TypeError(`<${tag}> is not an allowed SVG element`);
}

/**
 * The name checks for attribute `name` on `<tag>`, one by one. A name in `PLAIN_ATTRS` passes
 * all of them on every element, so callers that found it there skip this.
 */
export function checkName(tag: string, name: string): void {
  if (GRADIENT_ATTRS.has(name)) throw new TypeError(`${name} is not allowed on <${tag}>`);
  if (!isAllowedAttr(name)) throw new TypeError(`${name} is not an allowed SVG attribute`);
  if (name === 'href' && !HREF_TAGS.has(tag))
    throw new TypeError(`href is not allowed on <${tag}>`);
  if (name === 'xmlns' && tag !== 'svg') throw new TypeError(`xmlns is only allowed on <svg>`);
}

/** The attribute's value as written (before escaping), or undefined to skip it. */
export function formatValue(tag: string, name: string, value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (!PLAIN_ATTRS.has(name)) checkName(tag, name);
  return formatChecked(name, value);
}

function formatFixed(value: number, digits: number): string {
  if (!Number.isFinite(value)) throw new RangeError(`Cannot write the number ${value} into SVG`);
  if (value === 0) return '0';
  const raw = value.toFixed(digits);
  if (raw.includes('e')) return raw;
  let end = raw.length;
  while (end > 0 && raw[end - 1] === '0') end--;
  if (end > 0 && raw[end - 1] === '.') end--;
  const s = raw.slice(0, end);
  return s === '-0' || s === '' ? '0' : s;
}

/**
 * Formats a semicolon-separated timing/value list: 6 decimals by default, falling back to 16
 * decimals whenever rounding would collapse two distinct consecutive numbers or push an interior
 * `(0, 1)` boundary onto `0` or `1` (e.g. step 1 or step 3,000,000 of 3,000,000), keeping pure
 * decimal SVG animation syntax without scientific notation.
 */
function formatKeyList(numbers: readonly number[]): string {
  const short = numbers.map((n) => formatFixed(n, 6));
  for (let i = 0; i < numbers.length; i++) {
    const n = numbers[i]!;
    const s = short[i]!;
    const boundaryCollapsed = (n !== 0 && s === '0') || (n !== 1 && s === '1');
    const pairCollapsed = i > 0 && n !== numbers[i - 1] && s === short[i - 1];
    if (boundaryCollapsed || pairCollapsed) {
      return numbers.map((v) => formatFixed(v, 16)).join(';');
    }
  }
  return short.join(';');
}

/** Formats a positive SVG animation duration, preserving small decimals like `0.003` and large safe integers. */
export function formatDuration(value: number): string {
  if (!Number.isFinite(value) || value <= 0)
    throw new RangeError(`Cannot write duration ${value} into SVG`);
  if (value >= 1e21) return String(value);
  const short = formatFixed(value, 6);
  return short === '0' ? formatFixed(value, 16) : short;
}

/** `formatValue` for a defined value whose name has passed the name checks. */
export function formatChecked(name: string, value: unknown): string {
  if (typeof value === 'number') return name === 'dur' ? formatDuration(value) : num(value);
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    const list = value as readonly unknown[];
    for (const v of list) if (typeof v !== 'number') throw new TypeError(`${name} takes numbers`);
    const numbers = list as readonly number[];
    if (name === 'viewBox') return numbers.map(num).join(' ');
    if (name === 'values' || name === 'keyTimes' || name === 'keyPoints')
      return formatKeyList(numbers);
    if (name === 'points') {
      let out = '';
      for (let i = 0; i + 1 < numbers.length; i += 2) {
        out +=
          (i === 0 ? '' : ' ') + num(numbers[i] as number) + ',' + num(numbers[i + 1] as number);
      }
      return out;
    }
  }
  throw new TypeError(`Unsupported value for ${name}`);
}
