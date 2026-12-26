import type { DiagramParseContext, DiagramPlugin } from '@mermaid-js/core';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { resolveLimits, type Limits } from '@mermaid-js/core/limits';
import { flowchartConfigDefaults } from './generated/config-defaults.ts';
import { detectFlowchart, parseFlowchart } from './parser/index.ts';
import type { FlowModel, FlowParseOptions, FlowParseResult } from './parser/index.ts';
import { FlowchartLexer } from './parser/lexer.ts';
import { DIALECT, FlowchartParser, TABLE_DIALECT } from './parser/parser.ts';
import type { FlowRenderContext } from './render/context.ts';
import { prepare } from './render/prepare.ts';
import { layoutFlowchart, renderFlowchart, type FlowLayout } from './render/render.ts';
import { flowchartIcons, flowchartLabels } from './labels.ts';
import { theme } from './theme/table.ts';

/** The pipeline's limits, or the ones the integrator config implies (`maxEdges`). */
const limits = (ctx: DiagramParseContext): Readonly<Limits> =>
  ctx.limits ?? resolveLimits(ctx.config);

/** The parse options of `ctx`. */
export function parseOptions(ctx: DiagramParseContext): FlowParseOptions {
  const caps = limits(ctx);
  return {
    preprocessed: ctx.preprocessed,
    maxEdges: caps.maxEdges,
    maxNodes: caps.maxNodes,
    maxDepth: caps.maxDepth,
    inheritDir: ctx.config.flowchart?.inheritDir,
    claims: ctx.claims,
  };
}

/**
 * The flowchart diagram plugin (DESIGN §12.1). `parse` takes the whole source (front matter
 * included) and maps the config keys it honours (`maxEdges`, `flowchart.inheritDir`) to parse
 * options; every range is into the source. `layout` measures and lays out (DESIGN §6.1);
 * `render` writes the whole `<svg>` document into the writer.
 */
export const flowchart = {
  id: 'flowchart',
  aliases: ['graph', 'flowchart-v2', 'flowchart-elk', 'swimlane'] as readonly string[],
  formats: ['svg', 'ascii'] as const,
  layoutKind: 'graph' as const,
  // Lane drawing loads with the swimlane engine, for flowcharts only (spec #528, R-PERF-1).
  layoutParts: new Map([['swimlane', 'flowchartLanes']]) as ReadonlyMap<string, string>,
  extended: {
    // A note is first on its line, after `;` or after a directive, which can also split it.
    test: /(?:^|;|}%%)[^\S\n\r]*note(?:\s+\w+\s+of\b|[^\n;}]*%%\{)/im,
    load: (): Promise<DiagramPlugin<FlowModel, FlowLayout>> =>
      import('./notes.ts').then((m) =>
        m.withNotes(
          flowchart,
          parseOptions,
          [FlowchartLexer, FlowchartParser, DIALECT, TABLE_DIALECT],
          [layoutFlowchart, renderFlowchart, prepare]
        )
      ),
  },
  configDefaults: flowchartConfigDefaults as Readonly<Record<string, unknown>>,
  detector: (text: string): boolean => detectFlowchart(text) !== undefined,
  parse: (text: string, ctx: DiagramParseContext): FlowParseResult =>
    parseFlowchart(text, parseOptions(ctx)),
  labels: flowchartLabels,
  icons: flowchartIcons,
  theme,
  layout: (model: FlowModel, ctx: FlowRenderContext): FlowLayout => layoutFlowchart(model, ctx),
  render: (model: FlowModel, layout: FlowLayout, ctx: FlowRenderContext, w: SvgWriter): void =>
    renderFlowchart(model, layout, ctx, w),
} satisfies DiagramPlugin<FlowModel, FlowLayout>;
