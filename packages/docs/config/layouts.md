---
description: 'Layout algorithms available in Mermaid v13, including built-in layered layout and optional ELK, grid, and tidy-tree layout packages.'
---

# Layouts

This page lists the layout algorithms available in Mermaid v13 and how to enable optional layout engines.

## Built-in vs optional layouts

`mermaid` ships with four built-in layout engines inside `@mermaid-js/core` (`layered`, `tree`, `compass`, and `swimlane`) and uses **`layered`** as the default layout for graph diagrams (`dagre` is accepted as an alias for `layered`).

Optional layout engines live in separate packages so plain `mermaid` stays small and dependency-free:

- **`@mermaid-js/layout-elk`** (`layout: elk` and `elk.*`)
- **`@mermaid-js/layout-grid`** (`layout: grid`)
- **`@mermaid-js/layout-tidy-tree`** (`layout: tidy-tree`)

To use an optional layout, either register its package with `mermaid.registerLayoutLoaders(...)` or install [`@mermaid-js/mermaid-max`](../intro/installation.md), which pre-registers all three lazily on first use. Without the package registered, requesting `elk`, `grid`, or `tidy-tree` falls back to the diagram type's default layout engine with a warning diagnostic.

```js
import mermaid from 'mermaid';
import elkLayouts from '@mermaid-js/layout-elk';
import gridLayouts from '@mermaid-js/layout-grid';
import tidyTreeLayouts from '@mermaid-js/layout-tidy-tree';

mermaid.registerLayoutLoaders([...elkLayouts, ...gridLayouts, ...tidyTreeLayouts]);
```

## Supported Layouts

- **layered** *(default)*: Built-in layered layout for flowcharts and other graph diagrams, with curved, stepped, or straight edge routing. `dagre` maps to `layered`. See [Layered Layout](/config/layered).
- **elk** *(optional — `@mermaid-js/layout-elk` or `@mermaid-js/mermaid-max`)*: [ELK (Eclipse Layout Kernel)](https://www.eclipse.org/elk/). Supports `elk`, `elk.layered`, `elk.stress`, `elk.force`, `elk.mrtree`, `elk.sporeOverlap`, `elk.box`, `elk.rectpacking`, and `elk.radial`.
- **grid** *(optional — `@mermaid-js/layout-grid` or `@mermaid-js/mermaid-max`)*: Deterministic row/column layout for graph diagrams. See [Grid Layout](/syntax/grid-layout.html).
- **tidy-tree** *(optional — `@mermaid-js/layout-tidy-tree` or `@mermaid-js/mermaid-max`)*: Non-layered tidy tree layout for hierarchical diagrams such as mindmaps. See [Tidy Tree Configuration](/config/tidy-tree).

## How to Use

To pick a layout for a diagram, set `layout` in the diagram's YAML front matter or in `mermaid.initialize()`:

```mermaid
---
config:
  layout: layered
---
graph TD;
  A-->B;
  B-->C;
```
