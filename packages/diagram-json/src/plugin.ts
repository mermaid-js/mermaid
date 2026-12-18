import { graphLayout } from '@mermaid-js/core/layout';
import {
  cellLayout,
  layoutForUnits,
  type CellLayoutSource,
} from '@mermaid-js/core/internal/cell-layout';
import type { DiagramParseContext, DiagramPlugin, RenderContext } from '@mermaid-js/core';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { jsonConfigDefaults } from './generated/config-defaults.ts';
import { layoutJson, type JsonLayout } from './layout/layout.ts';
import type { JsonModel } from './model.ts';
import {
  detectJson,
  detectYaml,
  parseJson,
  parseYamlDiagram,
  type JsonParseResult,
} from './parser/index.ts';
import { renderJson } from './render/render.ts';
import { theme } from './theme/table.ts';

/**
 * The JSON diagram plugin (DESIGN §12.1, spec #1519, D793; spec #1626, D868): a graph type,
 * laid out with `ctx.layout` (core's `layered` unless `layout` names another engine) and drawn
 * through the `SvgWriter`. `theme` is the diagram's own table (`theme/table.ts`, D795), and
 * `configDefaults` are the `json` section's generated defaults. The registry loads it from the
 * package's `mermaid` manifest for both `json`/`json-beta` and `yaml`/`yaml-beta`.
 */
export const json = {
  id: 'json',
  aliases: ['yaml'] as readonly string[],
  formats: ['svg', 'ascii'] as const,
  [cellLayout]: () => import('./ascii.ts').then((entry) => entry.layoutCells),
  ...graphLayout,
  configDefaults: jsonConfigDefaults as Readonly<Record<string, unknown>>,
  detector: (text: string): boolean => detectJson(text) || detectYaml(text),
  parse: (text: string, ctx: DiagramParseContext): JsonParseResult => {
    const options = { preprocessed: ctx.preprocessed };
    return detectYaml(text, ctx.preprocessed)
      ? parseYamlDiagram(text, options)
      : parseJson(text, options);
  },
  layout: (model: JsonModel, ctx: RenderContext): JsonLayout =>
    layoutForUnits(model, ctx, layoutJson),
  render: (model: JsonModel, layout: JsonLayout, ctx: RenderContext, w: SvgWriter): void =>
    renderJson(model, layout, ctx, w),
  theme,
} satisfies DiagramPlugin<JsonModel, JsonLayout> & CellLayoutSource<JsonModel, JsonLayout>;
