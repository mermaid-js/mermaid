/**
 * The sources `shape-data-labels.spec.ts` compares with v12 (#1548), here so the capture
 * command captures them (`flowchart/model-capture.ts`, #1611). A spec source not listed here has
 * no captured v12 model.
 */
import { listedSource } from './capture/reader.ts';
import type { CorpusItem } from './types.ts';

export const SHAPE_DATA_LABEL_SOURCES = {
  plain: 'flowchart LR\n  A@{ label: "data **b**" } --> B',
  markdown: 'flowchart LR\n  A@{ label: "`data **b**`" } --> B',
  backToBack: 'flowchart TB\nF@{ shape: rect, }@{ label: x } --> b',
  twoLines: 'flowchart TB\n  A@{\n    label: "one\n      two"\n  }\n',
  directive: 'flowchart TB\n  A@{ label: "`sha%%{init: {}}%%pe`" }',
  bracket: 'flowchart LR\n  A["`md`"] --> B["plain"]\n  C@{ label: "data" }',
  bracketAfter: 'flowchart LR\n  A@{ label: "data" }\n  A["`md`"]\n  Z@{ label: "z" }',
  typedMarkdown: 'flowchart LR\n  A@{ label: "data", labelType: "markdown" }\n  Z@{ label: "z" }',
  typedString: 'flowchart LR\n  A@{ label: "data", labelType: "string" }\n  Z@{ label: "z" }',
  typedText: 'flowchart LR\n  A@{ label: "data", labelType: "text" }\n  Z@{ label: "z" }',
  otherFields: 'flowchart LR\n  A@{ label: "data", shape: rounded } -- "e" --> B',
  agentflow: 'agentflow-beta TB\n  A["`md`"] --> C\n  C@{ label: "`data`" }',
} as const;

/** The capture items of {@link SHAPE_DATA_LABEL_SOURCES}. */
export const shapeDataLabelItem = (source: string): CorpusItem =>
  listedSource('shape-data-labels', source);

export const SHAPE_DATA_LABEL_ITEMS: readonly CorpusItem[] =
  Object.values(SHAPE_DATA_LABEL_SOURCES).map(shapeDataLabelItem);
