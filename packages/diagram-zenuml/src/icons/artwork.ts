/** A local pack can provide this drawing data under `zenumlArtwork`, beside Iconify's `icons`. */
import {
  checkedPathData,
  checkStyle,
  iconArtworkTransform,
  iconGradientGeometry,
  iconGradientStop,
  type Attrs,
  type IconGradient,
  type SvgWriter,
} from '@mermaid-js/core/svg';
import type { SvgFragment } from '@mermaid-js/core/text';

function record(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function number(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 1e6)
    throw new RangeError('Invalid icon number');
  return value;
}

function string(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function transform(value: unknown): Attrs['transform'] {
  if (!record(value)) throw new TypeError('Invalid icon transform');
  const { offset, angle } = value;
  if (offset === undefined) return iconArtworkTransform(undefined, number(angle));
  if (!Array.isArray(offset) || offset.length !== 2) throw new TypeError('Invalid icon offset');
  return iconArtworkTransform(
    [number(offset[0]), number(offset[1])],
    angle === undefined ? undefined : number(angle)
  );
}

function gradient(value: unknown): IconGradient {
  if (
    !record(value) ||
    !Array.isArray(value.stops) ||
    value.stops.length < 2 ||
    value.stops.length > 16
  )
    throw new TypeError('Invalid icon gradient');
  const geometry = iconGradientGeometry({
    x1: string(value.x1),
    y1: string(value.y1),
    x2: string(value.x2),
    y2: string(value.y2),
    gradientTransform: string(value.gradientTransform),
  });
  if (!geometry) throw new TypeError('Invalid icon gradient coordinates');
  const stops: IconGradient['stops'][number][] = [];
  const rawStops: readonly unknown[] = value.stops;
  for (const stop of rawStops) {
    if (!record(stop)) throw new TypeError('Invalid icon gradient stop');
    const checked = iconGradientStop(string(stop.offset), string(stop.color), stops);
    if (!checked) throw new TypeError('Invalid icon gradient stop');
    stops.push(checked);
  }
  return { kind: 'icon', ...geometry, stops };
}

type PaintRef = (index: number) => Attrs['fill'];
type PreparedNode = (paint: PaintRef) => SvgFragment;
type MutableAttrs = { -readonly [K in keyof Attrs]: Attrs[K] };

function preparePaint(
  key: 'fill' | 'stroke',
  value: unknown,
  gradientCount: number
): (out: MutableAttrs, paint: PaintRef) => void {
  if (record(value)) {
    const index = number(value.gradient);
    if (!Number.isInteger(index) || index < 0 || index >= gradientCount)
      throw new TypeError('Unknown icon gradient');
    return (out, paint) => {
      out[key] = paint(index);
    };
  }
  const color = string(value);
  const result = color === undefined ? undefined : checkStyle([`${key}:${color}`]).shape[key];
  if (result === undefined) throw new TypeError('Invalid icon paint');
  return (out) => {
    out[key] = result;
  };
}

function prepareAttr(tag: 'g' | 'path', key: string, value: unknown, gradientCount: number) {
  switch (key) {
    case 'fill':
    case 'stroke':
      return preparePaint(key, value, gradientCount);
    case 'transform': {
      const checked = transform(value);
      return (out: MutableAttrs) => {
        out.transform = checked;
      };
    }
    case 'd': {
      if (tag !== 'path' || typeof value !== 'string' || value.length > 8192)
        throw new TypeError('Invalid icon path');
      const checked = checkedPathData(value);
      return (out: MutableAttrs) => {
        out.d = checked;
      };
    }
    case 'fill-rule':
      if (value !== 'evenodd' && value !== 'nonzero') throw new TypeError('Invalid icon fill rule');
      return (out: MutableAttrs) => {
        out['fill-rule'] = value;
      };
    case 'stroke-width': {
      if (typeof value !== 'string') throw new TypeError('Invalid icon stroke width');
      const checked = checkStyle([`stroke-width:${value}`]).shape['stroke-width'];
      if (checked === undefined) throw new TypeError('Invalid icon stroke width');
      return (out: MutableAttrs) => {
        out['stroke-width'] = checked;
      };
    }
    default:
      throw new TypeError('Unsupported icon attribute');
  }
}

function prepareNodes(input: unknown, gradientCount: number): PreparedNode[] {
  let remaining = 256;
  function prepare(value: unknown, depth: number): PreparedNode {
    if (--remaining < 0 || depth > 24 || !record(value)) throw new TypeError('Invalid icon node');
    const { tag, attrs, children } = value;
    if (tag !== 'g' && tag !== 'path') throw new TypeError('Unsupported icon node');
    if (!record(attrs) || (tag === 'path' && !Object.hasOwn(attrs, 'd')))
      throw new TypeError('Invalid icon attributes');
    const entries = Object.entries(attrs).map(([key, v]) =>
      prepareAttr(tag, key, v, gradientCount)
    );
    if (children !== undefined && (tag !== 'g' || !Array.isArray(children)))
      throw new TypeError('Invalid icon children');
    const nested = Array.isArray(children)
      ? children.map((child: unknown) => prepare(child, depth + 1))
      : undefined;
    return (paint) => {
      const converted: MutableAttrs = {};
      for (const entry of entries) entry(converted, paint);
      return {
        tag,
        attrs: converted,
        ...(nested ? { children: nested.map((child) => child(paint)) } : {}),
      };
    };
  }
  if (!Array.isArray(input)) throw new TypeError('Invalid icon nodes');
  return input.map((node: unknown) => prepare(node, 0));
}

function roundOffset(value: number): number {
  return Math.round(value * 1e6) / 1e6 || 0;
}

function prepareArtwork(asset: unknown) {
  if (!record(asset) || !Array.isArray(asset.viewBox) || asset.viewBox.length !== 4)
    throw new TypeError('Invalid icon view box');
  const [left, top, width, height] = asset.viewBox.map(number);
  if (left === undefined || top === undefined || !width || !height || width < 0 || height < 0)
    throw new RangeError('Invalid icon view box');
  if (
    asset.gradients !== undefined &&
    (!Array.isArray(asset.gradients) || asset.gradients.length > 16)
  )
    throw new TypeError('Invalid icon gradients');
  const gradients = Array.isArray(asset.gradients) ? asset.gradients.map(gradient) : [];
  const prepared = prepareNodes(asset.nodes, gradients.length);
  return { left, top, width, height, gradients, prepared };
}

/** Reads one asset from the existing per-API icon pack. No source markup or IDs enter the writer. */
export function artworkGlyph(
  pack: unknown,
  name: string,
  size: number,
  writer: SvgWriter,
  gradientsEnabled: boolean,
  warn: (warning: { code: string; message: string }) => void
): SvgFragment | undefined {
  if (!record(pack) || !Object.hasOwn(pack, 'zenumlArtwork')) return undefined;
  const assets = pack.zenumlArtwork;
  if (!record(assets) || !Object.hasOwn(assets, name)) return undefined;
  try {
    const { left, top, width, height, gradients, prepared } = prepareArtwork(assets[name]);
    const ratio = size / Math.max(width, height);
    const x = (size - width * ratio) / 2 - left * ratio;
    const y = (size - height * ratio) / 2 - top * ratio;
    const placement = iconArtworkTransform(
      x || y ? [roundOffset(x), roundOffset(y)] : undefined,
      undefined,
      gradientsEnabled ? ratio : roundOffset(ratio)
    );
    const children = prepared.map((node) =>
      node((index) => {
        if (gradientsEnabled) {
          const g = gradients[index];
          return g && writer.linearGradient(g);
        }
        warn({ code: 'ICON_SIMPLIFIED', message: `ZenUML icon ${name} uses a disabled gradient.` });
        return 'currentColor';
      })
    );
    return { tag: 'g', attrs: { transform: placement }, children };
  } catch {
    warn({ code: 'ICON_NOT_RENDERED', message: `Invalid ZenUML artwork for ${name}.` });
    return undefined;
  }
}
