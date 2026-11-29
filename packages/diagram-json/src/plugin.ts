import type { DiagramParseContext, DiagramPlugin, RenderContext } from '@mermaid-js/core';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { jsonConfigDefaults } from './generated/config-defaults.ts';
import { layoutJson, type JsonLayout } from './layout/layout.ts';
import type { JsonModel } from './model.ts';
import { detectJson, parseJson, type JsonParseResult } from './parser/index.ts';
import { renderJson } from './render/render.ts';
import { theme } from './theme/table.ts';

/**
 * The JSON diagram plugin (DESIGN §12.1, spec #1519, D793): a graph type, laid out with
 * `ctx.layout` (core's `layered` unless `layout` names another engine) and drawn through the
 * `SvgWriter`. `theme` is the diagram's own table (`theme/table.ts`, D795), and `configDefaults`
 * are the `json` section's generated defaults. The registry loads it from the package's `mermaid`
 * manifest.
 */
export const json = {
  id: 'json',
  formats: ['svg', 'ascii'] as const,
  layoutKind: 'graph' as const,
  configDefaults: jsonConfigDefaults as Readonly<Record<string, unknown>>,
  detector: (text: string): boolean => detectJson(text),
  parse: (text: string, ctx: DiagramParseContext): JsonParseResult =>
    parseJson(text, { preprocessed: ctx.preprocessed }),
  layout: (model: JsonModel, ctx: RenderContext): JsonLayout => layoutJson(model, ctx),
  render: (model: JsonModel, layout: JsonLayout, ctx: RenderContext, w: SvgWriter): void =>
    renderJson(model, layout, ctx, w),
  theme,
} satisfies DiagramPlugin<JsonModel, JsonLayout>;
