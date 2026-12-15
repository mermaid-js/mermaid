---
title: Plugins & Layouts
description: 'Optional Mermaid plugins (icons, TeX math, hand-drawn, interactions, HTML labels, Node autoload) and layout engines (layered, ELK, grid, tidy-tree).'
outline: 'deep'
---

# Plugins & Layouts

Optional features and external layout engines live in separate `@mermaid-js/*` packages so core `mermaid` stays zero-dependency. **Every installed plugin or layout must be registered in code** via `mermaid.registerPlugins([...])` — or install **`@mermaid-js/mermaid-max`** to get all browser-compatible first-party plugins and layouts pre-registered automatically (see **[Packages & Bundles](./packages.md)** or the **[Interactive Builder](./usage.md#install)**).

## Feature Plugins (`@mermaid-js/plugin-*`)

| Package | Export | Enables | Runtime Deps |
| :--- | :--- | :--- | :--- |
| `@mermaid-js/plugin-icons` | `{ icons }` | Iconify packs (`fa:fa-car`, icon shapes, `::icon()`, architecture/treeView/usecase icons) | None (bring Iconify JSON packs) |
| `@mermaid-js/plugin-math` | `{ math }` | `` `$$…$$` `` TeX math rendered to SVG paths (MathJax chunk loaded on first use) | None |
| `@mermaid-js/plugin-hand-drawn` | `{ handDrawn }` | Sketch rendering (`handDrawn: true`) | `roughjs` |
| `@mermaid-js/plugin-interactions` | `{ interactions }` | JSON/YAML click-to-fold, pie hover, JS `click` callbacks & sequence menus | None |
| `@mermaid-js/plugin-html-labels` | `{ htmlLabels }` | Sanitized `<foreignObject>` HTML labels (`htmlLabels: true`, browser DOM only) | `dompurify` |
| `@mermaid-js/plugin-autoload` | `{ autoload }` | Auto-registers all Mermaid plugins/layouts in `package.json` (Node `>= 20.19`) | None |

```js
import mermaid from 'mermaid';
import { handDrawn } from '@mermaid-js/plugin-hand-drawn';
import { htmlLabels } from '@mermaid-js/plugin-html-labels';
import { icons } from '@mermaid-js/plugin-icons';
import { interactions } from '@mermaid-js/plugin-interactions';
import { math } from '@mermaid-js/plugin-math';

await mermaid.registerPlugins([icons, math, handDrawn, interactions, htmlLabels]);
```

### Icons (`@mermaid-js/plugin-icons`) {#icons}

Register `icons`, then load Iconify JSON packs lazily via `registerIconPacks`:

```js
import { icons } from '@mermaid-js/plugin-icons';

await mermaid.registerPlugins([icons]);
mermaid.registerIconPacks([
  { name: 'fa', loader: () => import('@iconify-json/fa6-solid').then((m) => m.icons) },
  { name: 'logos', loader: () => import('@iconify-json/logos').then((m) => m.icons) },
]);
```

### Math, Interactions, HTML Labels & Autoload {#math}

- **TeX Math (`math`):** Wrap formulas in `` `$$…$$` `` inside labels. Emits pure SVG `<path>` glyphs with no external CSS required — see **[TeX Math](./math.md)** for full examples.
- **Interactions (`interactions`):** Plain links (`click A "https://…"`) work in core without a plugin. `interactions` adds JSON fold & pie hover at `securityLevel: 'strict'`, and JS `click` callbacks / sequence menus at `securityLevel: 'loose'`.
- **HTML Labels (`htmlLabels`):** Core renders `<b>`, `<i>`, `<u>`, `<s>`, `<sub>`, `<sup>`, `<br>`, inline links, and Markdown `` "`…`" `` as SVG `<text>` without DOMPurify, and `<img>` tags as SVG `<image>` once the integrator sets `initialize({ imageLabels: true })` (see **[Common Label Handling](../intro/common-label-handling.md)**). Add `htmlLabels` only for raw `<div>`/`<table>` HTML in a browser DOM (server rendering is unsupported), and always mount with `mermaid.mount()`, `mermaid.run()`, or `result.bindFunctions?.(el)`.
- **Node Autoload (`autoload`):** `import { autoload } from '@mermaid-js/plugin-autoload'; await autoload(mermaid);`

---

## Layouts {#layouts}

### Built-In Layouts (Included in `mermaid`)

| Layout | Used By | Notes |
| :--- | :--- | :--- |
| **`layered`** *(default; `dagre` is accepted as an alias)* | `flowchart`, `classDiagram`, `stateDiagram-v2`, `erDiagram`, `requirementDiagram`, `usecase-beta`, `agentflow` | Edge shape via `curve` (`'rounded'`, `'basis'`, `'linear'`, `'step'`, …) and crossing hops via top-level `lineHops` (`true`, `'arc'`, `'gap'`, `false`). |
| **`tree`** | `mindmap` *(default)* | Radial and hierarchical mindmap layout. |
| **`compass`** | `architecture-beta` *(default)* | Cardinal port (`T`, `B`, `L`, `R`) service routing. |
| **`swimlane`** | `swimlane-beta` *(default)* | Multi-lane rank layout. |

### Optional Layouts (`@mermaid-js/layout-elk`, `@mermaid-js/layout-grid`, `@mermaid-js/layout-tidy-tree`) {#tidy-tree}

Registering a layout package never changes the default layout — only diagrams that name the layout use it:

| Package | Default export | `layout:` names |
| :--- | :--- | :--- |
| `@mermaid-js/layout-elk` | `elkLayouts` | `elk`, `elk.layered`, `elk.stress`, `elk.force`, `elk.mrtree`, `elk.radial`, `elk.box`, `elk.rectpacking`, `elk.sporeOverlap` |
| `@mermaid-js/layout-grid` | `gridLayouts` | `grid` — row/column placement, see **[Grid Layout](../syntax/grid-layout.md)** |
| `@mermaid-js/layout-tidy-tree` | `tidyTreeLayouts` | `tidy-tree` — compact, non-layered trees for `mindmap` |

```bash
npm install @mermaid-js/layout-elk @mermaid-js/layout-grid @mermaid-js/layout-tidy-tree
```

```js
import mermaid from 'mermaid';
import elkLayouts from '@mermaid-js/layout-elk';
import gridLayouts from '@mermaid-js/layout-grid';
import tidyTreeLayouts from '@mermaid-js/layout-tidy-tree';

await mermaid.registerPlugins([elkLayouts, gridLayouts, tidyTreeLayouts]);
```

A diagram that names a layout whose package is not registered still renders: it falls back to a built-in engine and the result carries a warning (`ELK_NOT_INSTALLED`, `GRID_NOT_INSTALLED`, `TIDY_TREE_NOT_INSTALLED`, or `LAYOUT_UNKNOWN` for a name no engine provides).

```mermaid-example
---
config:
  layout: elk
---
flowchart LR
    A[Ingress] --> B[Service A] & C[Service B] --> D[(Cache)]
```
