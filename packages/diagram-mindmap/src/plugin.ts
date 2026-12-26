import { graphLayout } from '@mermaid-js/core/layout';
import type { DiagramParseContext, DiagramPlugin, RenderContext } from '@mermaid-js/core';
import { resolveLimits } from '@mermaid-js/core/limits';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { mindmapConfigDefaults } from './generated/config-defaults.ts';
import { mindmapIcons } from './icons.ts';
import {
  cellLayout,
  layoutForUnits,
  type CellLayoutSource,
} from '@mermaid-js/core/internal/cell-layout';
import { layoutMindmap, type MindmapLayout } from './layout/layout.ts';
import type { MindmapModel } from './model.ts';
import { detectMindmap, parseMindmap, type MindmapParseResult } from './parser/index.ts';
import type { MindmapRenderContext } from './render/context.ts';
import { renderMindmap } from './render/render.ts';
import { theme } from './theme/table.ts';

/**
 * The mindmap plugin (DESIGN §12.1, spec #294): `layoutKind: 'graph'`, laid out by the engine
 * `layout` names, core's `tree` unless a config layer sets another (D284); v12's `cose-bilkent`
 * maps to it silently (D282, amended by D888 so `tidy-tree` resolves to
 * `@mermaid-js/layout-tidy-tree`). `parse` takes the whole source and the integrator's node and
 * depth limits (R-SEC-5); `layout` measures and calls `ctx.layout()` only, so no engine is
 * bundled here; `render` writes the whole `<svg>` document. Text output is a separate lazy entry (D931). The registry loads
 * it from the package's `mermaid` manifest (#390); `configDefaults` are the `mindmap` section's
 * v12 defaults.
 */
export const mindmap = {
  id: 'mindmap',
  formats: ['svg', 'ascii'] as const,
  ...graphLayout,
  [cellLayout]: () => import('./ascii.ts').then((entry) => entry.layoutCells),
  layoutEngine: { default: 'tree', aliases: { 'cose-bilkent': 'tree' } },
  configDefaults: mindmapConfigDefaults as Readonly<Record<string, unknown>>,
  detector: (text: string): boolean => detectMindmap(text),
  parse: (text: string, ctx: DiagramParseContext): MindmapParseResult => {
    const caps = ctx.limits ?? resolveLimits(ctx.config);
    return parseMindmap(text, {
      preprocessed: ctx.preprocessed,
      colorBy: ctx.config.mindmap?.colorBy === 'depth' ? 'depth' : 'branch',
      maxNodes: caps.maxNodes,
      maxDepth: caps.maxDepth,
    });
  },
  labels: (model: MindmapModel): readonly string[] => model.nodes.map((n) => n.label),
  icons: mindmapIcons,
  layout: (model: MindmapModel, ctx: RenderContext): MindmapLayout =>
    layoutForUnits(model, ctx, layoutMindmap),
  render: (
    model: MindmapModel,
    layout: MindmapLayout,
    ctx: MindmapRenderContext,
    w: SvgWriter
  ): void => renderMindmap(model, layout, ctx, w),
  theme,
} satisfies DiagramPlugin<MindmapModel, MindmapLayout> &
  CellLayoutSource<MindmapModel, MindmapLayout>;
