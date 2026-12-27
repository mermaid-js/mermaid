---
title: Packages & Bundles
description: 'Mermaid v13 distribution tiers (@mermaid-js/mermaid-base, mermaid, @mermaid-js/mermaid-max), CDN entry points, FirstPartyDiagramId mappings, and all 34 diagram packages.'
outline: 'deep'
---

# Packages & Bundles

Mermaid v13 ships three distribution tiers with the same public API — pick the one that fits your bundle and install-size budget:

| Package | Diagrams Included | Plugins & Layouts Pre-Registered | Best For |
| :--- | :--- | :--- | :--- |
| **`mermaid`** *(default)* | All 34 first-party diagrams (lazy-loaded chunks) | Built-in layouts (`layered`, `tree`, `compass`, `swimlane`) only | Most web apps & docs sites — no third-party runtime dependencies |
| **`@mermaid-js/mermaid-max`** | All 34 first-party diagrams (lazy-loaded chunks) | All browser-compatible plugins (`math`, `htmlLabels`, `handDrawn`, `icons`, `interactions`) & layouts (`elk`, `grid`, `tidy-tree`) | Batteries-included apps & drop-in v12 feature parity |
| **`@mermaid-js/mermaid-base`** | None (install only the `@mermaid-js/diagram-*` packages you need) | Built-in layouts only | Minimal `node_modules`, serverless/edge, CLI, or container builds |

- **Not in any tier:** `@mermaid-js/plugin-autoload` (Node only) and the editor tooling packages (`@mermaid-js/language-*`) are installed separately. ZenUML is built in: `@mermaid-js/diagram-zenuml` is one of the 34 diagram packages.
- **Plugins activate on registration, not install:** Installing a `@mermaid-js/plugin-*` or `@mermaid-js/layout-*` package does nothing until you pass it to `mermaid.registerPlugins([...])` (or use `@mermaid-js/plugin-autoload` in Node).
- **Source maps:** Published packages omit source maps to keep install and CDN payloads small.

Use the **[Interactive Builder](./usage.md#install)** to generate your install command and TypeScript setup for any tier.

## CDN Entry Points

`mermaid` keeps v12's CDN entry point file names so existing `<script>` embeds continue to work:

| File in `dist/` | Format | Notes |
| :--- | :--- | :--- |
| `mermaid.esm.min.mjs` / `mermaid.esm.mjs` | ES module, lazy | **Recommended.** Loads each diagram type on demand from `dist/chunks/`. Minified and readable variants. |
| `mermaid.min.js` / `mermaid.js` | Classic script (IIFE), single file | Sets `globalThis.mermaid`, bundles all 34 diagram types and loads nothing later, like v12. Holds no optional plugins. |
| `mermaid.core.mjs` | ES module | Re-export of the npm entry, kept for bundler setups that import the v12 file name. |

The four CDN builds (`mermaid.esm*.mjs` and `mermaid*.js`) render `.mermaid` elements on page load (`startOnLoad` is on); `mermaid.core.mjs` keeps the npm default (`startOnLoad` is off). `@mermaid-js/mermaid-max` publishes the lazy ES module build only: `dist/mermaid-max.esm.min.mjs` and `dist/mermaid-max.esm.mjs`.

## Using `@mermaid-js/mermaid-base`

`@mermaid-js/mermaid-base` exposes the same API as `mermaid` (a default `mermaid` instance, the named methods and `createMermaid()`), but bundles no diagram packages and runs nothing on page load. Register the diagrams you install with `mermaid.registerPlugins()`, as eager plugin objects or lazy `{ id, loader }` entries. To enable `{ format: 'ascii' }`, attach each diagram's `/ascii` export:

```js
import mermaid from '@mermaid-js/mermaid-base';
import { flowchart } from '@mermaid-js/diagram-flowchart';
import { ascii as flowchartAscii } from '@mermaid-js/diagram-flowchart/ascii';

await mermaid.registerPlugins([
  { ...flowchart, ascii: flowchartAscii }, // eager SVG + ASCII
  { id: 'sequence', loader: () => import('@mermaid-js/diagram-sequence') }, // lazy SVG chunk
]);
```

Every first-party diagram type is still detected; rendering one that was not registered rejects with `MermaidError` (`code: 'UNSUPPORTED_DIAGRAM'`). If you already install `mermaid`, `mermaid/slim` exposes the same API as `@mermaid-js/mermaid-base`.

::: info Lazy entry ids vs. named exports
A lazy entry's `id` must match the plugin's `id`: `@mermaid-js/diagram-class` exports `{ classDiagram }` under id **`class`**, and `@mermaid-js/diagram-quadrant` exports `{ quadrant }` under id **`quadrantChart`**.
:::

## Using `@mermaid-js/mermaid-max`

`@mermaid-js/mermaid-max` pre-registers every public browser-compatible first-party plugin (`math`, `htmlLabels`, `handDrawn`, `icons`, `interactions`) and layout (`elk`, `grid`, `tidy-tree`) as lazy loaders on its own independent instance:

```js
import mermaid from '@mermaid-js/mermaid-max';

mermaid.initialize({ startOnLoad: false });
const { svg } = await mermaid.render('graph', 'flowchart LR\n  A["$$E = mc^2$$"] --> B[Max]');
```

Importing `@mermaid-js/mermaid-max` creates its own instance and never modifies `mermaid`'s.

::: warning HTML labels are installed but off in `mermaid-max`
The HTML labels plugin is pre-registered, but only the integrator can turn it on: call `mermaid.initialize({ htmlLabels: true })`. Diagram text cannot enable it (frontmatter is refused with a `CONFIG_SECURE_KEY` warning).
:::

*(For icons, still supply your Iconify JSON collections via `mermaid.registerIconPacks([...])`.)*

## Built-In Diagram Packages (34)

| Package | `FirstPartyDiagramId` | Named Export | Header Keywords | `ascii` | `./language` |
| :--- | :--- | :--- | :--- | :---: | :---: |
| `@mermaid-js/diagram-flowchart` | `flowchart` | `flowchart` | `flowchart`, `flowchart-elk`, `graph`, `swimlane`, `swimlane-beta` | Yes | Yes |
| `@mermaid-js/diagram-sequence` | `sequence` | `sequence` | `sequenceDiagram` | Yes | Yes |
| `@mermaid-js/diagram-class` | `class` | `classDiagram` | `classDiagram`, `classDiagram-v2` | Yes | Yes |
| `@mermaid-js/diagram-state` | `state` | `state` | `stateDiagram`, `stateDiagram-v2` | Yes | Yes |
| `@mermaid-js/diagram-er` | `er` | `er` | `erDiagram` | Yes | Yes |
| `@mermaid-js/diagram-gantt` | `gantt` | `gantt` | `gantt` | Yes | Yes |
| `@mermaid-js/diagram-journey` | `journey` | `journey` | `journey` | Yes | Yes |
| `@mermaid-js/diagram-gitgraph` | `gitGraph` | `gitGraph` | `gitGraph` | Yes | Yes |
| `@mermaid-js/diagram-pie` | `pie` | `pie` | `pie` | Yes | Yes |
| `@mermaid-js/diagram-mindmap` | `mindmap` | `mindmap` | `mindmap` | Yes | Yes |
| `@mermaid-js/diagram-timeline` | `timeline` | `timeline` | `timeline` | Yes | Yes |
| `@mermaid-js/diagram-zenuml` | `zenuml` | `zenuml` | `zenuml` | Yes | — |
| `@mermaid-js/diagram-sankey` | `sankey` | `sankey` | `sankey`, `sankey-beta` | Yes | Yes |
| `@mermaid-js/diagram-quadrant` | `quadrantChart` | `quadrant` | `quadrantChart` | Yes | Yes |
| `@mermaid-js/diagram-xychart` | `xychart` | `xychart` | `xychart`, `xychart-beta` | Yes | Yes |
| `@mermaid-js/diagram-requirement` | `requirement` | `requirement` | `requirement`, `requirementDiagram` | Yes | Yes |
| `@mermaid-js/diagram-c4` | `c4` | `c4` | `C4Context`, `C4Container`, `C4Component`, `C4Dynamic`, `C4Deployment`, `c4-beta` | Yes | Yes |
| `@mermaid-js/diagram-block` | `block` | `block` | `block`, `block-beta` | Yes | Yes |
| `@mermaid-js/diagram-packet` | `packet` | `packet` | `packet`, `packet-beta` | Yes | Yes |
| `@mermaid-js/diagram-kanban` | `kanban` | `kanban` | `kanban` | Yes | Yes |
| `@mermaid-js/diagram-architecture` | `architecture` | `architecture` | `architecture`, `architecture-beta` | Yes | Yes |
| `@mermaid-js/diagram-radar` | `radar` | `radar` | `radar`, `radar-beta` | Yes | Yes |
| `@mermaid-js/diagram-treemap` | `treemap` | `treemap` | `treemap`, `treemap-beta` | Yes | Yes |
| `@mermaid-js/diagram-venn` | `venn` | `venn` | `venn`, `venn-beta` | Yes | Yes |
| `@mermaid-js/diagram-ishikawa` | `ishikawa` | `ishikawa` | `ishikawa`, `ishikawa-beta` | Yes | Yes |
| `@mermaid-js/diagram-wardley` | `wardley` | `wardley` | `wardley`, `wardley-beta` | Yes | Yes |
| `@mermaid-js/diagram-cynefin` | `cynefin` | `cynefin` | `cynefin`, `cynefin-beta` | Yes | Yes |
| `@mermaid-js/diagram-treeview` | `treeView` | `treeView` | `treeView`, `treeView-beta` | Yes | Yes |
| `@mermaid-js/diagram-eventmodeling` | `eventmodeling` | `eventmodeling` | `eventmodeling` | Yes | Yes |
| `@mermaid-js/diagram-usecase` | `usecase` | `usecase` | `usecase`, `usecase-beta` | Yes | Yes |
| `@mermaid-js/diagram-railroad` | `railroad` | `railroad` | `railroad`, `railroad-beta`, `railroad-ebnf`, `railroad-ebnf-beta`, `railroad-abnf`, `railroad-abnf-beta`, `railroad-peg`, `railroad-peg-beta` | Yes | Yes |
| `@mermaid-js/diagram-agentflow` | `agentflow` | `agentflow` | `agentflow`, `agentflow-beta` | Yes | Yes |
| `@mermaid-js/diagram-json` | `json` | `json` | `json`, `json-beta`, `yaml`, `yaml-beta` | Yes | Yes |
| `@mermaid-js/diagram-info` | `info` | `info` | `info` | Yes | Yes |
