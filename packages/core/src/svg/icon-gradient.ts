import { escAttr } from './escape.ts';
import { checkColor } from './style.ts';
import type { SafeColor } from './types.ts';

/** A glyph's own user-space paint. The writer supplies its scope and local reference. */
export interface IconGradient {
  readonly kind: 'icon';
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly translate?: readonly [number, number];
  readonly scale?: readonly [number, number];
  readonly stops: readonly { readonly offset: number; readonly color: SafeColor }[];
}

export const MAX_ICON_STOPS = 16;
const LIMIT = 1e6;
const NUMBER = /^(?:[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/iu;
const FRACTION = /^(?:0|1|0?\.\d{1,6})$/u;
const TRANSFORM = /^(?:translate\(([^()]+)\)(?:\s+|$))?(?:scale\(([^()]+)\))?$/u;

function iconCoordinate(value: string | undefined): number | undefined {
  if (value === undefined || value.length > 40 || !NUMBER.test(value)) return undefined;
  const n = Number(value);
  return Math.abs(n) <= LIMIT ? n : undefined;
}

function parsePair(value: string | undefined): IconGradient['translate'] {
  if (value === undefined) return undefined;
  const values = value.trim().split(/\s*,\s*|\s+/u);
  if (values.length !== 2) return undefined;
  const [x, y] = values.map(iconCoordinate);
  return x === undefined || y === undefined ? undefined : [x, y];
}

/** The only transform grammar accepted for icon gradients, independently of shape transforms. */
function iconGradientTransform(
  value: string
): Pick<IconGradient, 'translate' | 'scale'> | undefined {
  if (value.length > 192) return undefined;
  const match = TRANSFORM.exec(value.trim());
  if (!match || !(match[1] || match[2])) return undefined;
  const translate = parsePair(match[1]);
  const scale = parsePair(match[2]);
  if ((match[1] && !translate) || (match[2] && (!scale || scale.includes(0)))) return undefined;
  return { translate, scale };
}

function iconStopOffset(value: string | undefined): number | undefined {
  if (value === undefined || !FRACTION.test(value)) return undefined;
  return Number(value);
}

function iconStopColor(value: string | undefined): SafeColor | undefined {
  if (value === undefined || value.length > 96 || /[();]/u.test(value)) return undefined;
  return checkColor(value);
}

/** Reads a glyph gradient's ends and transform, before the icon scanner collects its stops. */
export function iconGradientGeometry(
  raw: Readonly<
    Partial<Record<'x1' | 'y1' | 'x2' | 'y2' | 'gradientTransform', string | undefined>>
  >
): Omit<IconGradient, 'kind' | 'stops'> | undefined {
  const x1 = iconCoordinate(raw.x1);
  const y1 = iconCoordinate(raw.y1);
  const x2 = iconCoordinate(raw.x2);
  const y2 = iconCoordinate(raw.y2);
  if (x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined)
    return undefined;
  const transform =
    raw.gradientTransform === undefined ? {} : iconGradientTransform(raw.gradientTransform);
  return transform && { x1, y1, x2, y2, ...transform };
}

/** A glyph gradient's checked colour and offset. */
export function iconGradientStop(
  rawOffset: string | undefined,
  rawColor: string | undefined,
  previous?: IconGradient['stops']
): IconGradient['stops'][number] | undefined {
  const offset = iconStopOffset(rawOffset);
  const color = iconStopColor(rawColor);
  if (
    offset === undefined ||
    color === undefined ||
    (previous && (previous.length >= MAX_ICON_STOPS || offset < (previous.at(-1)?.offset ?? 0)))
  )
    return undefined;
  return { offset, color };
}

function validPair(value: unknown, allowZero: boolean): value is readonly [number, number] {
  if (!Array.isArray(value) || value.length !== 2) return false;
  const x: unknown = value[0];
  const y: unknown = value[1];
  return [x, y].every(
    (n) =>
      typeof n === 'number' && iconCoordinate(String(n)) !== undefined && (allowZero || n !== 0)
  );
}

function glyphTransform(g: IconGradient): string {
  const parts: string[] = [];
  for (const [kind, pair] of [
    ['translate', g.translate],
    ['scale', g.scale],
  ] as const) {
    if (pair === undefined) continue;
    if (!validPair(pair, kind === 'translate'))
      throw new RangeError('Invalid glyph gradient transform');
    parts.push(`${kind}(${pair.join(' ')})`);
  }
  return parts.join(' ');
}

function glyphStops(g: IconGradient): string {
  if (!Array.isArray(g.stops) || g.stops.length < 2 || g.stops.length > MAX_ICON_STOPS)
    throw new RangeError('Invalid glyph gradient stop count');
  let previous = 0;
  let result = '';
  for (const { offset, color } of g.stops) {
    if (
      typeof offset !== 'number' ||
      offset < previous ||
      typeof color !== 'string' ||
      iconGradientStop(String(offset), color)?.color !== color
    )
      throw new TypeError('Invalid glyph gradient stop');
    previous = offset;
    result += `<stop offset="${offset}" stop-color="${escAttr(color)}"/>`;
  }
  return result + '</linearGradient>';
}

/** Serializes the glyph variant after checking the descriptor at the writer boundary. */
export function iconGradientParts(g: IconGradient): { ends: string; stops: string } {
  const coordinates = [g.x1, g.y1, g.x2, g.y2];
  if (coordinates.some((n) => typeof n !== 'number' || iconCoordinate(String(n)) === undefined))
    throw new RangeError('Invalid glyph gradient coordinate');
  const transform = glyphTransform(g);
  const ends =
    ` x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}"` +
    (transform ? ` gradientTransform="${transform}"` : '');
  return { ends, stops: glyphStops(g) };
}
