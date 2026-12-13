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

export const diagrams: DiagramOption[] = [
  {
    id: 'flowchart',
    pkg: '@mermaid-js/diagram-flowchart',
    exportName: 'flowchart',
    label: 'Flowchart & Swimlane',
    supportsAscii: true,
  },
  {
    id: 'sequence',
    pkg: '@mermaid-js/diagram-sequence',
    exportName: 'sequence',
    label: 'Sequence',
    supportsAscii: true,
  },
  {
    id: 'class',
    pkg: '@mermaid-js/diagram-class',
    exportName: 'classDiagram',
    label: 'Class',
    supportsAscii: false,
  },
  {
    id: 'state',
    pkg: '@mermaid-js/diagram-state',
    exportName: 'state',
    label: 'State',
    supportsAscii: false,
  },
  {
    id: 'er',
    pkg: '@mermaid-js/diagram-er',
    exportName: 'er',
    label: 'ER',
    supportsAscii: true,
  },
  // Remaining diagrams (A–Z)
  {
    id: 'agentflow',
    pkg: '@mermaid-js/diagram-agentflow',
    exportName: 'agentflow',
    label: 'Agentflow',
    supportsAscii: true,
  },
  {
    id: 'architecture',
    pkg: '@mermaid-js/diagram-architecture',
    exportName: 'architecture',
    label: 'Architecture',
    supportsAscii: false,
  },
  {
    id: 'block',
    pkg: '@mermaid-js/diagram-block',
    exportName: 'block',
    label: 'Block',
    supportsAscii: true,
  },
  {
    id: 'c4',
    pkg: '@mermaid-js/diagram-c4',
    exportName: 'c4',
    label: 'C4',
    supportsAscii: true,
  },
  {
    id: 'cynefin',
    pkg: '@mermaid-js/diagram-cynefin',
    exportName: 'cynefin',
    label: 'Cynefin',
    supportsAscii: false,
  },
  {
    id: 'eventmodeling',
    pkg: '@mermaid-js/diagram-eventmodeling',
    exportName: 'eventmodeling',
    label: 'Event Modeling',
    supportsAscii: false,
  },
  {
    id: 'gantt',
    pkg: '@mermaid-js/diagram-gantt',
    exportName: 'gantt',
    label: 'Gantt',
    supportsAscii: false,
  },
  {
    id: 'gitGraph',
    pkg: '@mermaid-js/diagram-gitgraph',
    exportName: 'gitGraph',
    label: 'GitGraph',
    supportsAscii: false,
  },
  {
    id: 'info',
    pkg: '@mermaid-js/diagram-info',
    exportName: 'info',
    label: 'Info',
    supportsAscii: true,
  },
  {
    id: 'ishikawa',
    pkg: '@mermaid-js/diagram-ishikawa',
    exportName: 'ishikawa',
    label: 'Ishikawa',
    supportsAscii: true,
  },
  {
    id: 'json',
    pkg: '@mermaid-js/diagram-json',
    exportName: 'json',
    label: 'JSON & YAML',
    supportsAscii: true,
  },
  {
    id: 'kanban',
    pkg: '@mermaid-js/diagram-kanban',
    exportName: 'kanban',
    label: 'Kanban',
    supportsAscii: true,
  },
  {
    id: 'mindmap',
    pkg: '@mermaid-js/diagram-mindmap',
    exportName: 'mindmap',
    label: 'Mindmap',
    supportsAscii: false,
  },
  {
    id: 'packet',
    pkg: '@mermaid-js/diagram-packet',
    exportName: 'packet',
    label: 'Packet',
    supportsAscii: true,
  },
  {
    id: 'pie',
    pkg: '@mermaid-js/diagram-pie',
    exportName: 'pie',
    label: 'Pie',
    supportsAscii: false,
  },
  {
    id: 'quadrantChart',
    pkg: '@mermaid-js/diagram-quadrant',
    exportName: 'quadrant',
    label: 'Quadrant',
    supportsAscii: false,
  },
  {
    id: 'radar',
    pkg: '@mermaid-js/diagram-radar',
    exportName: 'radar',
    label: 'Radar',
    supportsAscii: false,
  },
  {
    id: 'railroad',
    pkg: '@mermaid-js/diagram-railroad',
    exportName: 'railroad',
    label: 'Railroad',
    supportsAscii: true,
  },
  {
    id: 'requirement',
    pkg: '@mermaid-js/diagram-requirement',
    exportName: 'requirement',
    label: 'Requirement',
    supportsAscii: true,
  },
  {
    id: 'sankey',
    pkg: '@mermaid-js/diagram-sankey',
    exportName: 'sankey',
    label: 'Sankey',
    supportsAscii: false,
  },
  {
    id: 'timeline',
    pkg: '@mermaid-js/diagram-timeline',
    exportName: 'timeline',
    label: 'Timeline',
    supportsAscii: false,
  },
  {
    id: 'treemap',
    pkg: '@mermaid-js/diagram-treemap',
    exportName: 'treemap',
    label: 'Treemap',
    supportsAscii: false,
  },
  {
    id: 'treeView',
    pkg: '@mermaid-js/diagram-treeview',
    exportName: 'treeView',
    label: 'TreeView',
    supportsAscii: true,
  },
  {
    id: 'usecase',
    pkg: '@mermaid-js/diagram-usecase',
    exportName: 'usecase',
    label: 'Use Case',
    supportsAscii: true,
  },
  {
    id: 'journey',
    pkg: '@mermaid-js/diagram-journey',
    exportName: 'journey',
    label: 'User Journey',
    supportsAscii: false,
  },
  {
    id: 'venn',
    pkg: '@mermaid-js/diagram-venn',
    exportName: 'venn',
    label: 'Venn',
    supportsAscii: false,
  },
  {
    id: 'wardley',
    pkg: '@mermaid-js/diagram-wardley',
    exportName: 'wardley',
    label: 'Wardley',
    supportsAscii: false,
  },
  {
    id: 'xychart',
    pkg: '@mermaid-js/diagram-xychart',
    exportName: 'xychart',
    label: 'XY Chart',
    supportsAscii: false,
  },
  {
    id: 'zenuml',
    pkg: '@mermaid-js/diagram-zenuml',
    exportName: 'zenuml',
    label: 'ZenUML',
    supportsAscii: false,
  },
];

export type Feature = (typeof features)[number];

export const layouts = [
  { id: '', name: 'Default', icon: 'vector-polyline' },
  { id: 'elk', name: 'ELK', icon: 'vector-arrange-above' },
  { id: 'grid', name: 'Grid', icon: 'view-grid-outline' },
  { id: 'tidy-tree', name: 'Tidy tree', icon: 'file-tree-outline' },
];
