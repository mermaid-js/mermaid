/**
 * Whether a measured label can be written as one bare `<text>` with v12's anchor and baseline.
 * Anything else (a style, a link, an attribute, an inline box) goes through `SvgWriter.label()`,
 * which is the only place that writes them.
 */
import type { MeasuredLabel, Run } from '@mermaid-js/core/text';

export interface PlainRunOptions {
  /** When true, a bold or italic run still counts as plain: the caller writes the emphasis. */
  readonly allowEmphasis?: boolean;
}

/** Whether `run` is text alone: no style, link or attributes, and not an inline box. */
export function isPlainRun(run: Run, { allowEmphasis = false }: PlainRunOptions = {}): boolean {
  if (run.kind === 'box' || run.link || run.attrs || run.underline || run.strike) return false;
  return allowEmphasis || (!run.bold && !run.italic);
}

/** The text of a label that is one line of one plain run, or undefined. */
export function plainLabelText(label: MeasuredLabel): string | undefined {
  const line = label.lines.length === 1 ? label.lines[0]! : [];
  const run = line.length === 1 ? line[0]! : undefined;
  return run && isPlainRun(run) ? run.text : undefined;
}
