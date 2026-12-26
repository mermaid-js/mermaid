/**
 * The flowchart plugin with notes (D966). `flowchart` names it in `extended`, so `mermaid` loads
 * it only for a text that may hold one, and any other flowchart loads none of it (R-PERF-1).
 */
import type { DiagramPlugin } from '@mermaid-js/core';
import type { flowchartLabels } from './labels.ts';
import type { FlowModel } from './parser/index.ts';
import { notesSyntax } from './parser/notes.ts';
import type { parseOptions } from './plugin.ts';
import { layoutWithNotes, renderWithNotes } from './render/notes.ts';
import type { FlowLayout } from './render/render.ts';

type Plugin = DiagramPlugin<FlowModel, FlowLayout>;

/** `base` with notes. `syntax`: what {@link notesSyntax} takes. */
export function withNotes(
  base: Plugin & { labels: typeof flowchartLabels },
  options: typeof parseOptions,
  ...syntax: Parameters<typeof notesSyntax>
): Plugin {
  const { parse } = notesSyntax(...syntax);
  return {
    ...base,
    parse: (text, ctx) => parse(text, options(ctx)),
    labels: (model) => [...base.labels(model), ...(model.notes ?? []).map((n) => n.text)],
    layout: layoutWithNotes,
    render: renderWithNotes,
  };
}
