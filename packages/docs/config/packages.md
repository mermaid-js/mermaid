---
title: Packages & mermaid-slim
description: 'When to use mermaid vs mermaid-slim to minimize install size, FirstPartyDiagramId mappings, and all 34 diagram packages.'
outline: 'deep'
---

# Packages & `mermaid-slim`

- **`mermaid`** *(default)* — Includes core and all 34 built-in diagram packages as dynamic `import()` chunks. At runtime, browsers only fetch the diagram types a page actually renders.
- **`mermaid-slim`** — Standalone core package **without** the 34 `@mermaid-js/diagram-*` dependencies, used to minimize `node_modules`, serverless/edge, CLI, or container **install size** when you only need specific diagrams.

Use the **[Interactive Builder](./usage.md#install)** (select **`mermaid-slim`**) to generate your exact install command and TypeScript snippet.

## Using `mermaid-slim`

Pass diagram plugins eagerly or as lazy `() => import(…)` loaders keyed by **`FirstPartyDiagramId`**. To enable `{ format: 'ascii' }`, attach each diagram's `/ascii` export:

```js
import { createMermaid } from 'mermaid-slim';
import { flowchart } from '@mermaid-js/diagram-flowchart';
import { ascii as flowchartAscii } from '@mermaid-js/diagram-flowchart/ascii';

const mermaid = createMermaid({
  diagrams: {
    flowchart: { ...flowchart, ascii: flowchartAscii }, // eager SVG + ASCII
    sequence: () => import('@mermaid-js/diagram-sequence'), // lazy SVG chunk
  },
});
```

::: info `FirstPartyDiagramId` keys vs. named exports
Object keys in `diagrams` must match each plugin's `id`: `@mermaid-js/diagram-class` exports `{ classDiagram }` under id **`class`**, and `@mermaid-js/diagram-quadrant` exports `{ quadrant }` under id **`quadrantChart`**.
:::

## Built-In Diagram Packages (34)

| Package | `FirstPartyDiagramId` | Named Export | Header Keywords | `ascii` | `./language` |
| :--- | :--- | :--- | :--- | :---: | :---: |
| `@mermaid-js/diagram-flowchart` | `flowchart` | `flowchart` | `flowchart`, `flowchart-elk`, `graph`, `swimlane-beta` | Yes | Yes |
| `@mermaid-js/diagram-sequence` | `sequence` | `sequence` | `sequenceDiagram` | Yes | Yes |
| `@mermaid-js/diagram-class` | `class` | `classDiagram` | `classDiagram`, `classDiagram-v2` | — | Yes |
| `@mermaid-js/diagram-state` | `state` | `state` | `stateDiagram`, `stateDiagram-v2` | — | Yes |
| `@mermaid-js/diagram-er` | `er` | `er` | `erDiagram` | Yes | Yes |
| `@mermaid-js/diagram-gantt` | `gantt` | `gantt` | `gantt` | — | Yes |
| `@mermaid-js/diagram-journey` | `journey` | `journey` | `journey` | — | Yes |
| `@mermaid-js/diagram-gitgraph` | `gitGraph` | `gitGraph` | `gitGraph` | — | Yes |
| `@mermaid-js/diagram-pie` | `pie` | `pie` | `pie` | — | Yes |
| `@mermaid-js/diagram-mindmap` | `mindmap` | `mindmap` | `mindmap` | — | Yes |
| `@mermaid-js/diagram-timeline` | `timeline` | `timeline` | `timeline` | — | Yes |
| `@mermaid-js/diagram-zenuml` | `zenuml` | `zenuml` | `zenuml` | — | — |
| `@mermaid-js/diagram-sankey` | `sankey` | `sankey` | `sankey`, `sankey-beta` | — | Yes |
| `@mermaid-js/diagram-quadrant` | `quadrantChart` | `quadrant` | `quadrantChart` | — | Yes |
| `@mermaid-js/diagram-xychart` | `xychart` | `xychart` | `xychart`, `xychart-beta` | — | Yes |
| `@mermaid-js/diagram-requirement` | `requirement` | `requirement` | `requirement`, `requirementDiagram` | Yes | Yes |
| `@mermaid-js/diagram-c4` | `c4` | `c4` | `C4Context`, `C4Container`, `C4Component`, `C4Dynamic`, `C4Deployment`, `c4-beta` | Yes | Yes |
| `@mermaid-js/diagram-block` | `block` | `block` | `block`, `block-beta` | Yes | Yes |
| `@mermaid-js/diagram-packet` | `packet` | `packet` | `packet`, `packet-beta` | Yes | Yes |
| `@mermaid-js/diagram-kanban` | `kanban` | `kanban` | `kanban` | Yes | Yes |
| `@mermaid-js/diagram-architecture` | `architecture` | `architecture` | `architecture`, `architecture-beta` | — | Yes |
| `@mermaid-js/diagram-radar` | `radar` | `radar` | `radar-beta` | — | Yes |
| `@mermaid-js/diagram-treemap` | `treemap` | `treemap` | `treemap`, `treemap-beta` | — | Yes |
| `@mermaid-js/diagram-venn` | `venn` | `venn` | `venn-beta` | — | Yes |
| `@mermaid-js/diagram-ishikawa` | `ishikawa` | `ishikawa` | `ishikawa`, `ishikawa-beta` | Yes | Yes |
| `@mermaid-js/diagram-wardley` | `wardley` | `wardley` | `wardley-beta` | — | Yes |
| `@mermaid-js/diagram-cynefin` | `cynefin` | `cynefin` | `cynefin-beta` | — | Yes |
| `@mermaid-js/diagram-treeview` | `treeView` | `treeView` | `treeView-beta` | Yes | Yes |
| `@mermaid-js/diagram-eventmodeling` | `eventmodeling` | `eventmodeling` | `eventmodeling` | — | Yes |
| `@mermaid-js/diagram-usecase` | `usecase` | `usecase` | `usecase-beta` | Yes | Yes |
| `@mermaid-js/diagram-railroad` | `railroad` | `railroad` | `railroad-beta`, `railroad-ebnf-beta`, `railroad-abnf-beta`, `railroad-peg-beta` | Yes | Yes |
| `@mermaid-js/diagram-agentflow` | `agentflow` | `agentflow` | `agentflow`, `agentflow-beta` | Yes | Yes |
| `@mermaid-js/diagram-json` | `json` | `json` | `json`, `json-beta`, `yaml`, `yaml-beta` | Yes | Yes |
| `@mermaid-js/diagram-info` | `info` | `info` | `info` | Yes | Yes |
