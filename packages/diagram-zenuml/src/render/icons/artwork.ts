import { checkedPathData, iconArtworkTransform } from '@mermaid-js/core/svg/glyph';
/** A local pack can provide this drawing data under `zenumlArtwork`, beside Iconify's `icons`. */
import { checkStyle, type Attrs } from '@mermaid-js/core/svg';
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

type MutableAttrs = { -readonly [K in keyof Attrs]: Attrs[K] };

function preparePaint(key: 'fill' | 'stroke', value: unknown) {
  const color = string(value);
  const result = color === undefined ? undefined : checkStyle([`${key}:${color}`]).shape[key];
  if (result === undefined) throw new TypeError('Invalid icon paint');
  return (out: MutableAttrs) => {
    out[key] = result;
  };
}

function prepareAttr(tag: 'g' | 'path', key: string, value: unknown) {
  switch (key) {
    case 'fill':
    case 'stroke':
      return preparePaint(key, value);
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

function prepareNodes(input: unknown): SvgFragment[] {
  let remaining = 256;
  function prepare(value: unknown, depth: number): SvgFragment {
    if (--remaining < 0 || depth > 24 || !record(value)) throw new TypeError('Invalid icon node');
    const { tag, attrs, children } = value;
    if (tag !== 'g' && tag !== 'path') throw new TypeError('Unsupported icon node');
    if (!record(attrs) || (tag === 'path' && !Object.hasOwn(attrs, 'd')))
      throw new TypeError('Invalid icon attributes');
    const entries = Object.entries(attrs).map(([key, v]) => prepareAttr(tag, key, v));
    if (children !== undefined && (tag !== 'g' || !Array.isArray(children)))
      throw new TypeError('Invalid icon children');
    const nested = Array.isArray(children)
      ? children.map((child: unknown) => prepare(child, depth + 1))
      : undefined;
    const converted: MutableAttrs = {};
    for (const entry of entries) entry(converted);
    return { tag, attrs: converted, ...(nested ? { children: nested } : {}) };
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
  if (asset.gradients !== undefined) throw new TypeError('Icon gradients are unsupported');
  const children = prepareNodes(asset.nodes);
  return { left, top, width, height, children };
}

/** Reads one asset from the existing per-API icon pack. No source markup or IDs enter the writer. */
export function artworkGlyph(
  pack: unknown,
  name: string,
  size: number,
  warn: (warning: { code: string; message: string }) => void
): SvgFragment | undefined {
  if (!record(pack) || !Object.hasOwn(pack, 'zenumlArtwork')) return undefined;
  const assets = pack.zenumlArtwork;
  if (!record(assets) || !Object.hasOwn(assets, name)) return undefined;
  try {
    const { left, top, width, height, children } = prepareArtwork(assets[name]);
    const ratio = size / Math.max(width, height);
    const x = (size - width * ratio) / 2 - left * ratio;
    const y = (size - height * ratio) / 2 - top * ratio;
    const placement = iconArtworkTransform(
      x || y ? [roundOffset(x), roundOffset(y)] : undefined,
      undefined,
      ratio
    );
    return { tag: 'g', attrs: { transform: placement }, children };
  } catch {
    warn({ code: 'ICON_NOT_RENDERED', message: `Invalid ZenUML artwork for ${name}.` });
    return undefined;
  }
}
