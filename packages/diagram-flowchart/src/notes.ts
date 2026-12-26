/**
 * The flowchart plugin with notes (D966). `flowchart` names it in `extended`, so `mermaid` loads
 * it only for a text that may hold one, and any other flowchart loads none of it (R-PERF-1).
 */
import type { DiagramPlugin } from '@mermaid-js/core';
import type { flowchartLabels } from './labels.ts';
import type { FlowModel } from './parser/index.ts';
import { notesSyntax } from './parser/notes.ts';
import type { parseOptions } from './plugin.ts';
import { notesDrawing } from './render/notes.ts';
import type { FlowLayout } from './render/render.ts';

/** `base` with notes. `syntax`, `drawing`: what {@link notesSyntax} and {@link notesDrawing} take. */
export function withNotes(
  base: DiagramPlugin<FlowModel, FlowLayout> & { labels: typeof flowchartLabels },
  options: typeof parseOptions,
  syntax: Parameters<typeof notesSyntax>,
  drawing: Parameters<typeof notesDrawing>
): DiagramPlugin<FlowModel, FlowLayout> {
  const { parse } = notesSyntax(...syntax);
  return {
    ...base,
    parse: (text, ctx) => parse(text, options(ctx)),
    labels: (model) => [...base.labels(model), ...(model.notes ?? []).map((n) => n.text)],
    ...notesDrawing(...drawing),
  };
}
