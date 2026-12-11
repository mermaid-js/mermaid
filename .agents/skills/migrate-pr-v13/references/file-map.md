# v12 to v13 file and package map

Reference for Step 3 of `migrate-pr-v13`. Use this to map every file touched by a v12 pull request (targeting pre-v13 `develop`) to its v13 home.

## Top-level packages and folders

| v12 path (`develop`) | v13 path | Notes |
| --- | --- | --- |
| `packages/mermaid/src/diagrams/<type>/` | `packages/diagram-<pkg>/` | One published package per diagram type (see table below) |
| `packages/parser/` (Langium grammars) | Removed — per-diagram `src/parser/` + `grammar/*.ebnf` | Hand-written lexers/parsers using `@mermaid-js/core/parser-kit` and `@mermaid-js/shared/parser/*` |
| `packages/mermaid-layout-elk/` | `packages/layout-elk/` (`@mermaid-js/layout-elk`) | Registered via `registerLayoutLoaders()` |
| `packages/mermaid-layout-tidy-tree/` | `packages/core/src/layout/tree/` | Built-in lazy layout chunk in core |
| `packages/mermaid-zenuml/` | `packages/diagram-zenuml/` (`@mermaid-js/diagram-zenuml`) | Ported as a diagram plugin package in v13 |
| `packages/mermaid-example-diagram/` | Removed | See `packages/docs/community/new-diagram.md` and `plugin-makers-guide.md` |
| `packages/tiny/`, `packages/mermaid-local-editor/` | Removed (dev explorer is `packages/dev/`; `packages/examples/` remains as `@mermaid-js/examples`) | Start dev explorer with `pnpm dev` |
| `packages/mermaid/src/docs/` and generated `docs/` | `packages/docs/` | Single source of truth for user docs; root `docs/` now holds maintainer notes (`docs/agents/`) only |
| `demos/*.html` | Removed (`dev-diagrams/` + `pnpm dev`) | Drop `demos/` edits from migrated PRs |
| `cypress/` and `e2e/rendering/<type>/**/*.spec.js` | Unit `*.spec.ts` + `e2e/diagrams/<type>/<tier>/*.mmd` | Cypress is gone; `e2e/rendering/mmd-snapshots.spec.ts` auto-photographs every `.mmd` fixture |
| `.changeset/*.md` (listing `mermaid`) | `.changeset/*.md` (listing changed v13 package(s)) | Name only the package(s) whose code changed, e.g. `@mermaid-js/diagram-sequence` |

## Diagram packages, conformance folders, and fixture folders

Folder names in `e2e/diagrams/` and `packages/conformance/src/` are historical and do not always match the package suffix or lowercase form.

| v12 `packages/mermaid/src/diagrams/<dir>` | v13 package | Plugin `id` | Conformance (`packages/conformance/src/<dir>`) | Fixtures (`e2e/diagrams/<dir>`) | Formats |
| --- | --- | --- | --- | --- | --- |
| `agentflow` | `packages/diagram-agentflow` | `agentflow` | `agentflow` | `agentflow` | svg, ascii |
| `architecture` | `packages/diagram-architecture` | `architecture` | `architecture` | `architecture` | svg |
| `block` | `packages/diagram-block` | `block` | `block` | `block` | svg, ascii |
| `c4` | `packages/diagram-c4` | `c4` | `c4`, `c4beta` | `c4`, `c4beta` | svg, ascii |
| `class` | `packages/diagram-class` | `class` | `class` | `class-diagram` | svg |
| `cynefin` | `packages/diagram-cynefin` | `cynefin` | `cynefin` | `cynefin` | svg |
| `er` | `packages/diagram-er` | `er` | `er` | `er-diagram` | svg, ascii |
| `eventmodeling` | `packages/diagram-eventmodeling` | `eventmodeling` | `eventmodeling` | `eventmodeling` | svg |
| `flowchart` | `packages/diagram-flowchart` | `flowchart` | `flowchart` | `flowchart` | svg, ascii |
| `gantt` | `packages/diagram-gantt` | `gantt` | `gantt` | `gantt` | svg |
| `git` | `packages/diagram-gitgraph` | `gitGraph` | `gitgraph` | `git` | svg |
| `info` | `packages/diagram-info` | `info` | `info` | `info` | svg, ascii |
| `ishikawa` | `packages/diagram-ishikawa` | `ishikawa` | `ishikawa` | `ishikawa` | svg, ascii |
| `kanban` | `packages/diagram-kanban` | `kanban` | `kanban` | `kanban` | svg, ascii |
| `mindmap` | `packages/diagram-mindmap` | `mindmap` | `mindmap` | `mindmap` | svg |
| `packet` | `packages/diagram-packet` | `packet` | `packet` | `packet` | svg, ascii |
| `pie` | `packages/diagram-pie` | `pie` | `pie` | `pie` | svg |
| `quadrant-chart` | `packages/diagram-quadrant` | `quadrantChart` | `quadrant` | `quadrant-chart` | svg |
| `radar` | `packages/diagram-radar` | `radar` | `radar` | `radar` | svg |
| `railroad` | `packages/diagram-railroad` | `railroad` | `railroad` | `railroad` | svg, ascii |
| `requirement` | `packages/diagram-requirement` | `requirement` | `requirement` | `requirement` | svg, ascii |
| `sankey` | `packages/diagram-sankey` | `sankey` | `sankey` | `sankey` | svg |
| `sequence` | `packages/diagram-sequence` | `sequence` | `sequence` | `sequence` | svg, ascii |
| `state` | `packages/diagram-state` | `state` | `state` | `state-diagram`, `state-diagram-v2` | svg |
| `timeline` | `packages/diagram-timeline` | `timeline` | `timeline` | `timeline` | svg |
| `treemap` | `packages/diagram-treemap` | `treemap` | `treemap` | `treemap` | svg |
| `treeView` | `packages/diagram-treeview` | `treeView` | `treeView` | `tree-view` | svg, ascii |
| `usecase` | `packages/diagram-usecase` | `usecase` | `usecase` | `usecase` | svg, ascii |
| `user-journey` | `packages/diagram-journey` | `journey` | `journey` | `journey` | svg |
| `venn` | `packages/diagram-venn` | `venn` | `venn` | `venn` | svg |
| `wardley` | `packages/diagram-wardley` | `wardley` | `wardley` | `wardley` | svg |
| `xychart` | `packages/diagram-xychart` | `xychart` | `xychart` | `xychart` | svg |
| `zenuml` (`packages/mermaid-zenuml/`) | `packages/diagram-zenuml` | `zenuml` | `zenuml` | `zenuml` | svg |
| _(new in v13)_ | `packages/diagram-json` | `json` | `json`, `yaml` | `json`, `yaml` | svg, ascii |
| `swimlanes` | `packages/core/src/layout/swimlane/` + `packages/diagram-flowchart/src/lanes/` | `flowchart` (type `swimlane`) | `swimlane` | `swimlanes` | svg, ascii |
| `error` | `packages/mermaid/src/errors.ts` + `packages/mermaid/src/dom.ts` | — | — | — | — |
| `common` | `packages/core/src/` and `packages/shared/src/` | — | — | — | — |

## Inside a diagram package

Exact module paths vary slightly by diagram (for example, `diagram-state` keeps its model under `src/parser/{model,fold,notices}.ts`, and `diagram-gantt` keeps task scheduling under `src/schedule/`).

| v12 file in `diagrams/<type>/` | v13 file in `packages/diagram-<pkg>/` |
| --- | --- |
| `parser/*.jison` or `packages/parser/src/language/<type>/*.langium` | `src/parser/tokens.ts`, `lexer.ts`, `parser.ts`, `ast.ts`, `convert.ts` + reference `grammar/<type>.ebnf` |
| `*Detector.ts` / `diagram-api/detectType.ts` regex | `src/parser/detect.ts` + `package.json` `mermaid` manifest (run `pnpm regen` to update `packages/mermaid/src/generated/registry.gen.ts`) |
| `*Db.ts` (mutable state singleton) | `src/model.ts` (plain immutable data) + `src/parser/convert.ts` (plus domain modules like `src/schedule/` in `diagram-gantt`) |
| `*Renderer*.ts` (d3 DOM construction) | `src/layout/` (measurement & geometry) + `src/render/` (pure `SvgWriter` emission) |
| `styles.js` / `styles.ts` (CSS string template) | `src/theme/vocabulary.ts` + `src/theme/` (theme variables; run `pnpm regen`) |
| `*Diagram.ts` (diagram definition wiring) | `src/plugin.ts` (`DiagramPlugin<M, L>`) + `src/index.ts` |
| _(editor support, new in v13)_ | `src/language.ts`, `src/facet/` (must never import layout or renderer) |
| _(text output, where supported)_ | `src/ascii.ts`, `src/ascii/` |
| _(workspace-only test exports)_ | `src/testing.ts` (`@mermaid-js/diagram-<pkg>/testing`, imported by `packages/conformance`) |
| `*.spec.ts` / `*.spec.js` | `src/**/*.spec.ts`, `src/v12-specs/` (ported v12 suites where present), and `packages/mermaid/src/<type>.spec.ts` (public API `createMermaid().render()`) |

## Core, shared rendering, layouts, plugins, and public API

| v12 path (`packages/mermaid/src/...`) | v13 path |
| --- | --- |
| `preprocess.ts`, `diagram-api/frontmatter.ts`, `diagram-api/comments.ts` | `packages/core/src/preprocess/` |
| `config.ts`, `config.type.ts`, `defaultConfig.ts`, `schemas/config.schema.yaml` | `packages/core/schema/config.schema.yaml` → `pnpm regen` → `packages/core/src/config/generated/`, plus `packages/core/src/config/resolve.ts` and per-plugin `configDefaults` |
| `themes/*.js` (`theme-default`, `theme-dark`, `theme-forest`, `theme-neutral`, `theme-base`, `theme-redux*`) | `packages/core/src/theme/specs/`, `packages/core/src/theme/vocabulary.ts` (plus per-diagram `src/theme/`) |
| `rendering-util/createText.ts`, `handle-markdown-text.ts`, `splitText.ts` | `packages/core/src/text/` (SVG text layout & measurement); HTML labels live in `packages/plugin-html-labels/` |
| `rendering-util/rendering-elements/shapes/*` | Multi-diagram shapes: `packages/shared/src/shapes/{kit,basic,extended,outline}.ts`; single-diagram shapes (e.g. `classBox.ts`, `erBox.ts`, `composite.ts`) moved into their owning `packages/diagram-<pkg>/src/` |
| `rendering-util/rendering-elements/edges.js`, `routePath.ts`, `edgeCornerRadius.ts`, `orthogonalEdgeClipping.js` | `packages/shared/src/svg/route.ts`, `packages/shared/src/svg/graph.ts` |
| `rendering-util/rendering-elements/markers.js`, `edgeMarker.ts` | `packages/shared/src/svg/arrowheads.ts` |
| `rendering-util/rendering-elements/lineJump.ts` | `packages/core/src/layout/hops/` |
| `rendering-util/rendering-elements/clusters.js`, `nodes.ts` | Per-diagram `src/render/` + `packages/shared/src/svg/document.ts`, `node-paint.ts` |
| `rendering-util/layout-algorithms/dagre/`, `layered/` | `packages/core/src/layout/layered/` |
| `rendering-util/layout-algorithms/grid/` | `packages/core/src/layout/grid/` |
| `rendering-util/layout-algorithms/swimlanes/` | `packages/core/src/layout/swimlane/` + `packages/diagram-flowchart/src/lanes/` |
| `rendering-util/layout-algorithms/elk/` and `packages/mermaid-layout-elk/` | `packages/layout-elk/` |
| `rendering-util/layout-algorithms/cose-bilkent/` and `packages/mermaid-layout-tidy-tree/` | `packages/core/src/layout/tree/` (mindmap's default engine; `cose-bilkent` and `tidy-tree` map to `tree`) |
| `rendering-util/layout-algorithms/ddlt/` | `packages/core/src/layout/compass/` (built-in) and `packages/layout-tala/` (private) |
| `rendering-util/icons.ts` | `packages/plugin-icons/` + `packages/shared/src/svg/icons.ts`, `unknown-icon.ts` |
| `interactionDb.ts`, click binding, sequence actor menus | `packages/plugin-interactions/` |
| `look: 'handDrawn'` / roughjs rendering | `packages/plugin-hand-drawn/` |
| `htmlLabels: true` / `<foreignObject>` + DOMPurify | `packages/plugin-html-labels/` |
| KaTeX / `$$...$$` math rendering | `packages/plugin-math/` |
| `mermaid.ts`, `mermaidAPI.ts`, `Diagram.ts` | `packages/mermaid/src/api.ts`, `prepare.ts`, `draw.ts`, `draw-context.ts`, `dom.ts`, `index.ts`, `slim.ts` |
| `diagram-api/detectType.ts`, `diagramAPI.ts`, `loadDiagram.ts`, `regexes.ts` | `packages/mermaid/src/registry.ts` + generated `packages/mermaid/src/generated/registry.gen.ts` |
| `accessibility.ts` | `packages/shared/src/svg/document.ts` + per-diagram parsers (`accTitle`, `accDescr`) |

## Test and spec mapping

| v12 test location | v13 test location |
| --- | --- |
| `packages/mermaid/src/diagrams/<type>/*.spec.ts` | `packages/diagram-<pkg>/src/**/*.spec.ts` (unit/parser/layout) or `packages/mermaid/src/<type>.spec.ts` (through `createMermaid().render()`) |
| `packages/mermaid/src/mermaidAPI.spec.ts`, `config.spec.ts` | `packages/mermaid/src/api.spec.ts`, `config-layers.spec.ts`, `packages/core/src/config/*.spec.ts` |
| `packages/mermaid/src/rendering-util/**/*.spec.ts` | Beside the target file in `packages/core/src/...` or `packages/shared/src/...` |
| `e2e/rendering/<type>/**/*.spec.js` or `cypress/integration/rendering/*.spec.js` | Delete spec duplication; put diagram text in `e2e/diagrams/<type>/nightly-check/<name>.mmd` (only if `visual:hashes` shows no existing fixture covers it) and assert numbers/attributes in a Vitest `*.spec.ts` |
| Browser-only behaviour (DOM `run()`/`mount()`, canvas measurer, CSS themes, bundlers) | `e2e/dom/`, `e2e/browser/`, `e2e/dev/`, `e2e/language/`, `e2e/platform/` (Playwright specs that assert behaviour and take no screenshots) |
| Parity against v12 | `packages/conformance/src/<type>/`, `packages/conformance/divergences/<type>.json` |
