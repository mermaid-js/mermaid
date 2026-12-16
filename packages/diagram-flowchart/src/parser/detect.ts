/**
 * Flowchart detection, as v12's `flowDetector-v2`, `flowchart-elk` and `swimlane` detectors saw
 * the text: after the front matter, with directives and `%%` comments removed. `swimlane` (and
 * its alias `swimlane-beta`, D946) is flowchart's syntax with the swimlane engine as its default
 * layout (D534).
 */
import { diagramStart, preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';

/** v12 diagram type of a flowchart source, or undefined when it is not one. */
export type FlowchartType = 'flowchart-v2' | 'flowchart-elk' | 'swimlane';

// `swimlane-beta` keeps v12's `\b` boundary; bare `swimlane` also rejects `-` (D946).
const WORD = /\w/;
const WORD_OR_DASH = /[\w-]/;

export function detectFlowchart(
  src: string,
  pre: PreprocessResult = preprocess(src)
): FlowchartType | undefined {
  const start = diagramStart(src, pre);
  if (src.startsWith('flowchart-elk', start)) return 'flowchart-elk';
  if (
    (src.startsWith('swimlane-beta', start) && !WORD.test(src.charAt(start + 13))) ||
    (src.startsWith('swimlane', start) && !WORD_OR_DASH.test(src.charAt(start + 8)))
  ) {
    return 'swimlane';
  }
  if (src.startsWith('graph', start) || src.startsWith('flowchart', start)) return 'flowchart-v2';
  return undefined;
}
