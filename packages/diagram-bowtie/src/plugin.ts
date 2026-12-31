import type { DiagramParseContext, DiagramPlugin, RenderContext } from '@mermaid-js/core';
import { resolveLimits } from '@mermaid-js/core/limits';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { layoutBowtie } from './layout.ts';
import type { BowtieLayout } from './layout.ts';
import type { BowtieModel } from './model.ts';
import { detectBowtie, parseBowtie } from './parser/index.ts';
import type { BowtieParseResult } from './parser/index.ts';
import { renderBowtie } from './render.ts';
import { bowtieConfigDefaults } from './generated/config-defaults.ts';

export const bowtie = {
  id: 'bowtie',
  formats: ['svg', 'ascii'] as const,
  layoutKind: 'custom' as const,
  configDefaults: bowtieConfigDefaults as Readonly<Record<string, unknown>>,
  detector: (text: string): boolean => detectBowtie(text),
  parse: (text: string, ctx: DiagramParseContext): BowtieParseResult => {
    const limits = ctx.limits ?? resolveLimits(ctx.config);
    return parseBowtie(text, {
      preprocessed: ctx.preprocessed,
      maxNodes: limits.maxNodes,
      maxEdges: limits.maxEdges,
      maxSourceLength: limits.maxSourceLength,
    });
  },
  labels: (model: BowtieModel): readonly string[] => [
    ...(model.title ? [model.title] : []),
    ...model.nodes.map((node) => node.label),
  ],
  layout: (model: BowtieModel, ctx: RenderContext): BowtieLayout => layoutBowtie(model, ctx),
  render: (model: BowtieModel, layout: BowtieLayout, ctx: RenderContext, w: SvgWriter): void =>
    renderBowtie(model, layout, ctx, w),
} satisfies DiagramPlugin<BowtieModel, BowtieLayout>;
