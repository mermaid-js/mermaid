import { graphLayout } from '@mermaid-js/core/layout';
import type { DiagramParseContext, DiagramPlugin } from '@mermaid-js/core';
import { resolveLimits } from '@mermaid-js/core/limits';
import type { SvgWriter } from '@mermaid-js/core/svg';
import {
  layoutState,
  type CompleteStateLayout,
  type StateLayout,
  type StateRenderContext,
} from './layout/index.ts';
import { detectState, parseState } from './parser/index.ts';
import type { StateModel, StateParseResult } from './parser/index.ts';
import { renderState } from './render/render.ts';
import { stateConfigDefaults } from './generated/config-defaults.ts';
import { stateLabels } from './labels.ts';
import { theme } from './theme/table.ts';

/**
 * The state diagram plugin (DESIGN §12.1): `stateDiagram` and `stateDiagram-v2`, one renderer
 * (D101). `parse` takes the whole source (front matter included); `layout` measures and lays
 * out (#144); `render` writes the whole `<svg>` document into the writer (#146). Registered by
 * the package's `mermaid` manifest (#148); `configDefaults` are the `state` section's v12 defaults.
 */
export const state = {
  id: 'state',
  aliases: ['stateDiagram', 'stateDiagram-v2'] as readonly string[],
  formats: ['svg', 'ascii'] as const,
  ...graphLayout,
  configDefaults: stateConfigDefaults as Readonly<Record<string, unknown>>,
  detector: (text: string): boolean => detectState(text),
  parse: (text: string, ctx: DiagramParseContext): StateParseResult => {
    const caps = ctx.limits ?? resolveLimits(ctx.config);
    return parseState(text, {
      preprocessed: ctx.preprocessed,
      maxEdges: caps.maxEdges,
      maxNodes: caps.maxNodes,
      maxDepth: caps.maxDepth,
    });
  },
  labels: stateLabels,
  layout: (model: StateModel, ctx: StateRenderContext): CompleteStateLayout =>
    layoutState(model, ctx),
  render: (model: StateModel, layout: StateLayout, ctx: StateRenderContext, w: SvgWriter): void =>
    renderState(model, layout, ctx, w),
  theme,
} satisfies DiagramPlugin<StateModel, StateLayout>;
