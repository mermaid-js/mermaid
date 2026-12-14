import { checkColor } from './style.ts';
import type { SafeColor } from './types.ts';

/** A glyph's own user-space paint. The writer supplies its scope and local reference. */
export interface IconGradient {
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

export function iconCoordinate(value: string | undefined): number | undefined {
  if (value === undefined || value.length > 40 || !NUMBER.test(value)) return undefined;
  const n = Number(value);
  return Math.abs(n) <= LIMIT ? n : undefined;
}

function pair(value: string | undefined): IconGradient['translate'] {
  if (value === undefined) return undefined;
  const values = value.trim().split(/\s*,\s*|\s+/u);
  if (values.length !== 2) return undefined;
  const [x, y] = values.map(iconCoordinate);
  return x === undefined || y === undefined ? undefined : [x, y];
}

/** The only transform grammar accepted for icon gradients, independently of shape transforms. */
export function iconGradientTransform(
  value: string
): Pick<IconGradient, 'translate' | 'scale'> | undefined {
  if (value.length > 192) return undefined;
  const match = TRANSFORM.exec(value.trim());
  if (!match || !(match[1] || match[2])) return undefined;
  const translate = pair(match[1]);
  const scale = pair(match[2]);
  if ((match[1] && !translate) || (match[2] && (!scale || scale.includes(0)))) return undefined;
  return { translate, scale };
}

export function iconStopOffset(value: string | undefined): number | undefined {
  if (value === undefined || !FRACTION.test(value)) return undefined;
  return Number(value);
}

export function iconStopColor(value: string | undefined): SafeColor | undefined {
  if (value === undefined || value.length > 96 || /[();]/u.test(value)) return undefined;
  return checkColor(value);
}
