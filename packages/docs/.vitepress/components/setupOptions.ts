interface PluginOption {
  id: string;
  pkg: string;
  label: string;
  kind: 'extension' | 'layout';
  importStmt: string;
  symbol: string;
  description: string;
  sizeHint: string;
}

export interface DiagramOption {
  id: string;
  pkg: string;
  exportName: string;
  label: string;
  supportsAscii: boolean;
}

export const DIAGRAM_LABELS: Readonly<Record<string, string>> = {
  flowchart: 'Flowchart & Swimlane',
  sequence: 'Sequence',
  class: 'Class',
  state: 'State',
  er: 'ER',
  agentflow: 'Agentflow',
  architecture: 'Architecture',
  block: 'Block',
  c4: 'C4',
  cynefin: 'Cynefin',
  eventmodeling: 'Event Modeling',
  gantt: 'Gantt',
  gitGraph: 'GitGraph',
  info: 'Info',
  ishikawa: 'Ishikawa',
  json: 'JSON & YAML',
  kanban: 'Kanban',
  mindmap: 'Mindmap',
  packet: 'Packet',
  pie: 'Pie',
  quadrantChart: 'Quadrant',
  radar: 'Radar',
  railroad: 'Railroad',
  requirement: 'Requirement',
  sankey: 'Sankey',
  timeline: 'Timeline',
  treemap: 'Treemap',
  treeView: 'TreeView',
  usecase: 'Use Case',
  journey: 'User Journey',
  venn: 'Venn',
  wardley: 'Wardley',
  xychart: 'XY Chart',
  zenuml: 'ZenUML',
};

export const features = [
  {
    id: 'icons',
    pkg: '@mermaid-js/plugin-icons',
    label: 'Icons',
    kind: 'extension',
    importStmt: "import { icons } from '@mermaid-js/plugin-icons';",
    symbol: 'icons',
    description: 'Iconify icon packs (fa:, logos:, mindmap & architecture icons)',
    sizeHint: '+5.1 kB gz',
  },
  {
    id: 'math',
    pkg: '@mermaid-js/plugin-math',
    label: 'TeX Math',
    kind: 'extension',
    importStmt: "import { math } from '@mermaid-js/plugin-math';",
    symbol: 'math',
    description: '$$…$$ math typeset to SVG paths (lazy 662 kB MathJax chunk on use)',
    sizeHint: '+0.6 kB gz (lazy)',
  },
  {
    id: 'hand-drawn',
    pkg: '@mermaid-js/plugin-hand-drawn',
    label: 'Hand-Drawn Look',
    kind: 'extension',
    importStmt: "import { handDrawn } from '@mermaid-js/plugin-hand-drawn';",
    symbol: 'handDrawn',
    description: 'Deterministic sketch style (handDrawn: true)',
    sizeHint: '+10.9 kB gz',
  },
  {
    id: 'interactions',
    pkg: '@mermaid-js/plugin-interactions',
    label: 'Interactions',
    kind: 'extension',
    importStmt: "import { interactions } from '@mermaid-js/plugin-interactions';",
    symbol: 'interactions',
    description: 'Click callbacks, sequence menus, JSON fold & pie hover',
    sizeHint: '+4.9 kB gz',
  },
  {
    id: 'html-labels',
    pkg: '@mermaid-js/plugin-html-labels',
    label: 'HTML Labels',
    kind: 'extension',
    importStmt: "import { htmlLabels } from '@mermaid-js/plugin-html-labels';",
    symbol: 'htmlLabels',
    description: 'Sanitized <foreignObject> HTML in labels (htmlLabels: true)',
    sizeHint: '+16.5 kB gz',
  },
  {
    id: 'layout-elk',
    pkg: '@mermaid-js/layout-elk',
    label: 'ELK Layouts',
    kind: 'layout',
    importStmt: "import elkLayouts from '@mermaid-js/layout-elk';",
    symbol: 'elkLayouts',
    description:
      'elk, elk.layered, elk.stress, elk.mrtree, elk.force, elk.radial, elk.box, elk.rectpacking, elk.sporeOverlap (lazy 441 kB chunk)',
    sizeHint: '+0.8 kB gz (lazy)',
  },
  {
    id: 'layout-grid',
    pkg: '@mermaid-js/layout-grid',
    label: 'Grid Layout',
    kind: 'layout',
    importStmt: "import gridLayouts from '@mermaid-js/layout-grid';",
    symbol: 'gridLayouts',
    description: "Row and column placement with orthogonal edges (layout: 'grid')",
    sizeHint: '+0.5 kB gz (lazy)',
  },
  {
    id: 'layout-tidy-tree',
    pkg: '@mermaid-js/layout-tidy-tree',
    label: 'Tidy Tree Layout',
    kind: 'layout',
    importStmt: "import tidyTreeLayouts from '@mermaid-js/layout-tidy-tree';",
    symbol: 'tidyTreeLayouts',
    description: "Non-layered hierarchical tree layout (layout: 'tidy-tree')",
    sizeHint: '+2.4 kB gz',
  },
] as const satisfies readonly PluginOption[];

export type Feature = (typeof features)[number];

export const layouts = [
  { id: 'elk', name: 'ELK', icon: 'mdi-vector-arrange-above' },
  { id: 'grid', name: 'Grid', icon: 'mdi-view-grid-outline' },
  { id: 'tidy-tree', name: 'Tidy tree', icon: 'mdi-file-tree-outline' },
];
