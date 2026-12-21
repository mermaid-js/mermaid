import { streamWriter, type Attrs, type OutlinePaint } from '@mermaid-js/core/svg';
import { describe, expect, it } from 'vitest';
import { drawIcon, iconInset } from './assets.ts';
import type { FlowRenderContext, FlowWarning } from './context.ts';
import type { NodeView } from './prepare.ts';

const EMPTY_LABEL = {
  lines: [],
  indents: [],
  widths: [],
  width: 0,
  height: 0,
  lineHeight: 16,
  baseline: 12,
};

const PAINT = '#333' as OutlinePaint;
const ATTRS: Attrs = { fill: '#eee' as OutlinePaint, stroke: '#333' as OutlinePaint };

function makeView(
  vertex: Record<string, unknown>,
  opts: { w?: number; h?: number; labelHeight?: number } = {}
): NodeView {
  return {
    id: 'n1',
    shape: 'icon',
    w: opts.w ?? 80,
    h: opts.h ?? 80,
    label: { ...EMPTY_LABEL, height: opts.labelHeight ?? 0 },
    labelDy: 0,
    vertex: { id: 'n1', icon: 'fa:star', ...vertex },
  } as unknown as NodeView;
}

describe('flowchart icon assets (drawIcon & iconInset)', () => {
  it('warns when no icon extension is installed or glyph is missing, and draws quiet pending/glyph frames', () => {
    const warnings: FlowWarning[] = [];
    const baseCtx = { warn: (w: FlowWarning) => warnings.push(w) } as unknown as FlowRenderContext;

    const wNoExt = streamWriter();
    drawIcon(wNoExt, makeView({ form: 'square' }), ATTRS, PAINT, baseCtx, 16);
    expect(warnings.map((w) => w.code)).toEqual(['ICON_NOT_RENDERED', 'ICON_UNAVAILABLE']);
    expect(wNoExt.finish()).toContain('<rect');

    warnings.length = 0;
    const inlineWarnings: FlowWarning[] = [];
    const ctxMissing = {
      ...baseCtx,
      inline: { warn: (w: FlowWarning) => inlineWarnings.push(w) },
      icon: () => undefined,
    } as unknown as FlowRenderContext;
    const wMissing = streamWriter();
    drawIcon(wMissing, makeView({ form: 'rounded' }), ATTRS, PAINT, ctxMissing, 16);
    expect(inlineWarnings.map((w) => w.code)).toEqual(['ICON_NOT_RENDERED', 'ICON_UNAVAILABLE']);
    expect(wMissing.finish()).toContain('rx="5"');

    warnings.length = 0;
    const ctxNull = { ...baseCtx, icon: () => null } as unknown as FlowRenderContext;
    const wNull = streamWriter();
    drawIcon(wNull, makeView({}), ATTRS, PAINT, ctxNull, 16);
    expect(warnings.map((w) => w.code)).toEqual(['ICON_UNAVAILABLE']);
    expect(wNull.finish()).not.toContain('<rect');

    warnings.length = 0;
    const ctxPending = {
      ...baseCtx,
      icon: () => 'pending' as const,
    } as unknown as FlowRenderContext;
    const wPending = streamWriter();
    drawIcon(wPending, makeView({ form: 'circle' }), ATTRS, PAINT, ctxPending, 16);
    expect(warnings).toEqual([]);
    expect(wPending.finish()).toContain('<circle');

    const ctxGlyph = {
      ...baseCtx,
      icon: () => ({ tag: 'path', attrs: { d: 'M0 0 L10 10' } }),
    } as unknown as FlowRenderContext;
    const wGlyph = streamWriter();
    drawIcon(wGlyph, makeView({ form: 'circle', assetHeight: 40 }), ATTRS, PAINT, ctxGlyph, 16);
    const svg = wGlyph.finish();
    expect(svg).toContain('<circle');
    expect(svg).toContain('stroke="#eee"');
    expect(svg).toContain('<path d="M0 0 L10 10"');
  });

  it('computes iconInset for unframed, circle, and square frames across all four sides and label positions', () => {
    expect(iconInset(makeView({}), 1, 0, 16)).toBe(0);

    const sqBottom = makeView({ form: 'square', pos: 'b' }, { w: 100, h: 100, labelHeight: 20 });
    expect(iconInset(sqBottom, 1, -20, 16)).toBeGreaterThan(0);
    expect(iconInset(sqBottom, 3, 45, 16)).toBe(0);
    expect(iconInset(sqBottom, 0, 0, 16)).toBeGreaterThanOrEqual(0);
    expect(iconInset(sqBottom, 2, 0, 16)).toBeGreaterThanOrEqual(0);
    expect(iconInset(sqBottom, 0, 200, 16)).toBeGreaterThan(0);

    const circTop = makeView({ form: 'circle', pos: 't' }, { w: 120, h: 120, labelHeight: 20 });
    expect(iconInset(circTop, 1, 20, 16)).toBeGreaterThan(0);
    expect(iconInset(circTop, 1, -55, 16)).toBe(0);
    expect(iconInset(circTop, 0, 0, 16)).toBeGreaterThanOrEqual(0);
    expect(iconInset(circTop, 2, 0, 16)).toBeGreaterThanOrEqual(0);

    const circNoLabel = makeView({ form: 'circle' }, { w: 100, h: 100, labelHeight: 0 });
    expect(iconInset(circNoLabel, 0, 200, 16)).toBe(0);
    expect(iconInset(circNoLabel, 1, 200, 16)).toBe(0);
  });
});
