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

function keyNum(value: number): string {
  if (!Number.isFinite(value)) throw new RangeError(`Cannot write the number ${value} into SVG`);
  const rounded = Math.round(value * 1e6) / 1e6;
  return rounded === 0 ? '0' : String(rounded);
}

/** `formatValue` for a defined value whose name has passed the name checks. */
export function formatChecked(name: string, value: unknown): string {
  if (typeof value === 'number') return num(value);
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    const list = value as readonly unknown[];
    for (const v of list) if (typeof v !== 'number') throw new TypeError(`${name} takes numbers`);
    const numbers = list as readonly number[];
    if (name === 'viewBox') return numbers.map(num).join(' ');
    if (name === 'values' || name === 'keyTimes' || name === 'keyPoints')
      return numbers.map(keyNum).join(';');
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
