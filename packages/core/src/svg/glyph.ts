import { isPathData } from './inert.ts';
import type { PathData, Transform } from './types.ts';

/** Create a safe path value from a static SVG asset's path attribute. */
export function checkedPathData(value: string): PathData {
  if (!isPathData(value)) throw new TypeError('Invalid SVG path data');
  return value as PathData;
}

/**
 * A glyph asset's authored offset and rotation, or its placement and uniform scale.
 * Structured numbers keep source precision without accepting a raw transform string.
 */
export function iconArtworkTransform(
  offset?: readonly [number, number],
  angle?: number,
  zoom?: number
): Transform {
  const bounded = (n: unknown): n is number =>
    typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1e6;
  const x: unknown = offset?.[0];
  const y: unknown = offset?.[1];
  let placement = '';
  if (offset !== undefined) {
    if (!bounded(x) || !bounded(y)) throw new RangeError('Invalid icon offset');
    const separator = zoom === undefined ? ' ' : ',';
    placement = `translate(${x}${separator}${y})`;
  }
  if (
    (angle !== undefined && !bounded(angle)) ||
    (zoom !== undefined && (!bounded(zoom) || zoom <= 0))
  )
    throw new RangeError('Invalid icon transform');
  const rotation = angle === undefined ? '' : `rotate(${angle})`;
  const scaling = zoom === undefined ? '' : `scale(${zoom})`;
  return [placement, rotation, scaling].filter(Boolean).join(' ') as Transform;
}

/** The unrounded scale of a uniformly sized, authored icon. */
export function iconScale(factor: number): Transform {
  if (!Number.isFinite(factor) || factor <= 0) throw new RangeError('Invalid icon scale');
  return `scale(${factor},${factor})` as Transform;
}
