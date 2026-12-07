import type { DiagramParseContext, DiagramPlugin, RenderContext } from '@mermaid-js/core';
import { resolveLimits } from '@mermaid-js/core/limits';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { zenumlConfigDefaults } from './generated/config-defaults.ts';
import { zenumlLabels } from './labels.ts';
import { layoutZenuml, type ZenumlLayout } from './layout/index.ts';
import type { ZenumlModel } from './model.ts';
import { detectZenuml, parseZenuml, type ZenumlParseResult } from './parser/index.ts';
import { renderZenuml } from './render/index.ts';
import { theme } from './theme/table.ts';

/**
 * The ZenUML sequence diagram plugin (`layoutKind: 'custom'`, D331).
 * `parse` produces {@link ZenumlModel} and a typed AST; `layout` computes {@link ZenumlLayout}
 * in `px` or `cell` units; `render` writes the `<svg>` document through `SvgWriter`.
 */
export const zenuml = {
  id: 'zenuml',
  formats: ['svg', 'ascii'] as const,
  layoutKind: 'custom' as const,
  detector: (text: string): boolean => detectZenuml(text),
  parse: (text: string, ctx: DiagramParseContext): ZenumlParseResult => {
    const caps = ctx.limits ?? resolveLimits(ctx.config);
    return parseZenuml(text, {
      preprocessed: ctx.preprocessed,
      maxEdges: caps.maxEdges,
      maxNodes: caps.maxNodes,
      maxDepth: caps.maxDepth,
    });
  },
  labels: zenumlLabels,
  layout: (model: ZenumlModel, ctx: RenderContext): ZenumlLayout => layoutZenuml(model, ctx),
  render: (model: ZenumlModel, layout: ZenumlLayout, ctx: RenderContext, w: SvgWriter): void =>
    renderZenuml(model, layout, ctx, w),
  configDefaults: zenumlConfigDefaults as Readonly<Record<string, unknown>>,
  theme,
} satisfies DiagramPlugin<ZenumlModel, ZenumlLayout>;
