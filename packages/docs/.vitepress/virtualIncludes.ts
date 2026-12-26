import { markdownTable } from 'markdown-table';
import { diagramData } from '../../examples/src/index.ts';

interface ShapeDocRow {
  semanticName: string;
  name: string;
  shortName: string;
  description: string;
  aliases: string[];
}

const FLOWCHART_SHAPES: readonly ShapeDocRow[] = [
  { semanticName: 'Bang', name: 'Bang', shortName: 'bang', description: 'Bang', aliases: ['bang'] },
  { semanticName: 'Browser', name: 'Browser', shortName: 'browser', description: 'Browser window', aliases: [] },
  { semanticName: 'Bucket', name: 'Bucket', shortName: 'bucket', description: 'Object storage bucket', aliases: [] },
  { semanticName: 'Card', name: 'Notched Rectangle', shortName: 'notch-rect', description: 'Represents a card', aliases: ['card', 'notched-rectangle'] },
  { semanticName: 'Cloud', name: 'Cloud', shortName: 'cloud', description: 'Cloud', aliases: ['cloud'] },
  { semanticName: 'Collate', name: 'Hourglass', shortName: 'hourglass', description: 'Represents a collate operation', aliases: ['collate', 'hourglass'] },
  { semanticName: 'Com Link', name: 'Lightning Bolt', shortName: 'bolt', description: 'Communication link', aliases: ['com-link', 'lightning-bolt'] },
  { semanticName: 'Comment', name: 'Curly Brace', shortName: 'brace', description: 'Adds a comment', aliases: ['brace-l', 'comment'] },
  { semanticName: 'Comment Right', name: 'Curly Brace', shortName: 'brace-r', description: 'Adds a comment', aliases: [] },
  { semanticName: 'Comment with braces on both sides', name: 'Curly Braces', shortName: 'braces', description: 'Adds a comment', aliases: [] },
  { semanticName: 'Console', name: 'Console (terminal window)', shortName: 'console', description: 'Terminal or console window', aliases: [] },
  { semanticName: 'Data Input/Output', name: 'Lean Right', shortName: 'lean-r', description: 'Represents input or output', aliases: ['in-out', 'lean-right'] },
  { semanticName: 'Data Input/Output', name: 'Lean Left', shortName: 'lean-l', description: 'Represents output or input', aliases: ['lean-left', 'out-in'] },
  { semanticName: 'Data Store', name: 'Data Store', shortName: 'datastore', description: 'Data flow diagram data store', aliases: ['data-store'] },
  { semanticName: 'Database', name: 'Cylinder', shortName: 'cyl', description: 'Database storage', aliases: ['cylinder', 'database', 'db'] },
  { semanticName: 'Decision', name: 'Diamond', shortName: 'diam', description: 'Decision-making step', aliases: ['decision', 'diamond', 'question'] },
  { semanticName: 'Delay', name: 'Half-Rounded Rectangle', shortName: 'delay', description: 'Represents a delay', aliases: ['half-rounded-rectangle'] },
  { semanticName: 'Direct Access Storage', name: 'Horizontal Cylinder', shortName: 'h-cyl', description: 'Direct access storage', aliases: ['das', 'horizontal-cylinder'] },
  { semanticName: 'Disk Storage', name: 'Lined Cylinder', shortName: 'lin-cyl', description: 'Disk storage', aliases: ['disk', 'lined-cylinder'] },
  { semanticName: 'Display', name: 'Curv Trapezoid', shortName: 'curv-trap', description: 'Represents a display', aliases: ['curved-trapezoid', 'display'] },
  { semanticName: 'Divided Process', name: 'Divided Rectangle', shortName: 'div-rect', description: 'Divided process shape', aliases: ['div-proc', 'divided-process', 'divided-rectangle'] },
  { semanticName: 'Document', name: 'Document', shortName: 'doc', description: 'Represents a document', aliases: ['doc', 'document'] },
  { semanticName: 'Event', name: 'Rounded Rectangle', shortName: 'rounded', description: 'Represents an event', aliases: ['event'] },
  { semanticName: 'Extract', name: 'Triangle', shortName: 'tri', description: 'Extraction process', aliases: ['extract', 'triangle'] },
  { semanticName: 'Folder', name: 'Folder', shortName: 'folder', description: 'Folder or directory', aliases: ['directory'] },
  { semanticName: 'Fork/Join', name: 'Filled Rectangle', shortName: 'fork', description: 'Fork or join in process flow', aliases: ['join'] },
  { semanticName: 'Internal Storage', name: 'Window Pane', shortName: 'win-pane', description: 'Internal storage', aliases: ['internal-storage', 'window-pane'] },
  { semanticName: 'Junction', name: 'Filled Circle', shortName: 'f-circ', description: 'Junction point', aliases: ['filled-circle', 'junction'] },
  { semanticName: 'Lined Document', name: 'Lined Document', shortName: 'lin-doc', description: 'Lined document', aliases: ['lined-document'] },
  { semanticName: 'Lined/Shaded Process', name: 'Lined Rectangle', shortName: 'lin-rect', description: 'Lined process shape', aliases: ['lin-proc', 'lined-process', 'lined-rectangle', 'shaded-process'] },
  { semanticName: 'Loop Limit', name: 'Trapezoidal Pentagon', shortName: 'notch-pent', description: 'Loop limit step', aliases: ['loop-limit', 'notched-pentagon'] },
  { semanticName: 'Manual File', name: 'Flipped Triangle', shortName: 'flip-tri', description: 'Manual file operation', aliases: ['flipped-triangle', 'manual-file'] },
  { semanticName: 'Manual Input', name: 'Sloped Rectangle', shortName: 'sl-rect', description: 'Manual input step', aliases: ['manual-input', 'sloped-rectangle'] },
  { semanticName: 'Manual Operation', name: 'Trapezoid Base Top', shortName: 'trap-t', description: 'Represents a manual task', aliases: ['inv-trapezoid', 'manual', 'trapezoid-top'] },
  { semanticName: 'Multi-Document', name: 'Stacked Document', shortName: 'docs', description: 'Multiple documents', aliases: ['documents', 'st-doc', 'stacked-document'] },
  { semanticName: 'Multi-Process', name: 'Stacked Rectangle', shortName: 'st-rect', description: 'Multiple processes', aliases: ['processes', 'procs', 'stacked-rectangle'] },
  { semanticName: 'Odd', name: 'Odd', shortName: 'odd', description: 'Odd shape', aliases: [] },
  { semanticName: 'Paper Tape', name: 'Flag', shortName: 'flag', description: 'Paper tape', aliases: ['paper-tape'] },
  { semanticName: 'Person', name: 'Person', shortName: 'person', description: 'Person (circular head above a rounded body)', aliases: [] },
  { semanticName: 'Prepare Conditional', name: 'Hexagon', shortName: 'hex', description: 'Preparation or condition step', aliases: ['hexagon', 'prepare'] },
  { semanticName: 'Priority Action', name: 'Trapezoid Base Bottom', shortName: 'trap-b', description: 'Priority action', aliases: ['priority', 'trapezoid', 'trapezoid-bottom'] },
  { semanticName: 'Process', name: 'Rectangle', shortName: 'rect', description: 'Standard process shape', aliases: ['proc', 'process', 'rectangle'] },
  { semanticName: 'Start', name: 'Circle', shortName: 'circle', description: 'Starting point', aliases: ['circ'] },
  { semanticName: 'Start', name: 'Small Circle', shortName: 'sm-circ', description: 'Small starting point', aliases: ['small-circle', 'start'] },
  { semanticName: 'Stop', name: 'Double Circle', shortName: 'dbl-circ', description: 'Represents a stop point', aliases: ['double-circle'] },
  { semanticName: 'Stop', name: 'Framed Circle', shortName: 'fr-circ', description: 'Stop point', aliases: ['framed-circle', 'stop'] },
  { semanticName: 'Stored Data', name: 'Bow Tie Rectangle', shortName: 'bow-rect', description: 'Stored data', aliases: ['bow-tie-rectangle', 'stored-data'] },
  { semanticName: 'Subprocess', name: 'Framed Rectangle', shortName: 'fr-rect', description: 'Subprocess', aliases: ['framed-rectangle', 'subproc', 'subprocess', 'subroutine'] },
  { semanticName: 'Summary', name: 'Crossed Circle', shortName: 'cross-circ', description: 'Summary', aliases: ['crossed-circle', 'summary'] },
  { semanticName: 'Tagged Document', name: 'Tagged Document', shortName: 'tag-doc', description: 'Tagged document', aliases: ['tag-doc', 'tagged-document'] },
  { semanticName: 'Tagged Process', name: 'Tagged Rectangle', shortName: 'tag-rect', description: 'Tagged process', aliases: ['tag-proc', 'tagged-process', 'tagged-rectangle'] },
  { semanticName: 'Terminal Point', name: 'Stadium', shortName: 'stadium', description: 'Terminal point', aliases: ['pill', 'terminal'] },
  { semanticName: 'Text Block', name: 'Text Block', shortName: 'text', description: 'Text block', aliases: [] },
];

function fenceFor(code: string): string {
  const runs = code.match(/`+/g) ?? [];
  const maxLen = runs.reduce((m, r) => Math.max(m, r.length), 2);
  return '`'.repeat(Math.max(3, maxLen + 1));
}

export function buildDiagramExamplesDoc(): string {
  const sections: string[] = [];
  for (const { name, description, examples } of diagramData) {
    sections.push(`## ${name}`, '', description, '');
    for (const { title, code } of examples) {
      const fence = fenceFor(code);
      sections.push(`### ${title}`, '', `${fence}mermaid-collapsed`, code.trim(), fence, '');
    }
  }
  return sections.join('\n');
}

export function buildShapesTableDoc(): string {
  return markdownTable(
    [
      [
        '**Semantic Name**',
        '**Shape Name**',
        '**Short Name**',
        '**Description**',
        '**Alias Supported**',
      ],
      ...FLOWCHART_SHAPES.map((s) => [
        s.semanticName,
        s.name,
        `\`${s.shortName}\``,
        s.description,
        s.aliases.map((a) => `\`${a}\``).join(', '),
      ]),
    ],
    { align: ['l', 'l', 'l', 'l', 'l'], alignDelimiters: false }
  );
}

const VIRTUAL_INCLUDES_RE = /<!--\s*@include:\s*virtual:([A-Za-z0-9_-]+)\s*-->/g;

let cachedExamplesDoc: string | undefined;
let cachedShapesDoc: string | undefined;

export function expandVirtualIncludes(src: string): string {
  if (!src.includes('virtual:')) return src;
  return src.replace(VIRTUAL_INCLUDES_RE, (full, key: string) => {
    if (key === 'diagramExamples') {
      cachedExamplesDoc ??= buildDiagramExamplesDoc();
      return cachedExamplesDoc;
    }
    if (key === 'shapesTable') {
      cachedShapesDoc ??= buildShapesTableDoc();
      return cachedShapesDoc;
    }
    return full;
  });
}
