---
description: 'How Mermaid turns diagram text into SVG: the pipeline stages, the packages that own them, the import rules, config, themes, text measurement, layout, the SVG writer, plugins and the size and speed budgets.'
---

# Architecture

This page explains how a diagram goes from text to output, and why the code is divided the way it is. It is an overview. For the location of each folder, see [Repository layout](./repo-layout.md).

Mermaid renders a diagram in a fixed sequence of stages, called the pipeline:

```
text → preprocess → detect → parse → layout → render → SVG string
```

Three ideas shape the rest of this page:

- Every stage is a function of its inputs. It reads no global state, no DOM and no clock.
- The code is split into packages with strict import rules, so that a page loads only what the diagram in front of it needs.
- The result is a string. Putting it in a page is a separate, optional step.

## The pipeline

```mermaid
flowchart TD
  text["Diagram text"] --> pre["Preprocess<br/>core"]
  pre -- "PreprocessResult" --> det["Detect<br/>mermaid"]
  det -- "Detected: type and plugin id" --> load["Load the diagram package<br/>mermaid"]
  load -- "DiagramPlugin" --> conf["Resolve config<br/>core"]
  conf -- "ResolvedConfig" --> parse["Parse<br/>diagram package"]
  parse -- "ParseResult: model, AST, diagnostics" --> layout["Layout<br/>diagram package, layout engine"]
  layout -- "the layout: sizes and positions" --> render["Render<br/>diagram package"]
  render -- "calls on SvgWriter" --> out["SVG string"]
```

| Stage | Input | Output | Owner |
| --- | --- | --- | --- |
| Preprocess | The diagram text | A `PreprocessResult`: where the diagram body starts, the front matter, the `%%{init}%%` directives and any diagnostics | `preprocess()` in [`core/src/preprocess`](../../core/src/preprocess) |
| Detect | The text and the `PreprocessResult` | A `Detected`: the diagram type and the id of the plugin that draws it | `Registry.detect()` in [`mermaid-base/src/registry.ts`](../../mermaid-base/src/registry.ts) |
| Resolve config | The config sources | A `ResolvedConfig`, frozen | [`core/src/config`](../../core/src/config) |
| Parse | The whole text and a `DiagramParseContext` | A `ParseResult`: the model, the AST, diagnostics and symbols | `parse` of the diagram's `DiagramPlugin` |
| Layout | The model and a `RenderContext` | The layout: every size and position, as plain data | `layout` of the diagram's `DiagramPlugin`, often with a layout engine from core |
| Render | The model, the layout, the `RenderContext` and an `SvgWriter` | The SVG document, as a string | `render` of the diagram's `DiagramPlugin`, writing through core's `SvgWriter` |

Some details matter when you work on a stage:

- **Preprocess does not rewrite the text.** The front matter, the directives and every diagnostic are ranges into the original text. The parser gets the whole text and starts at the body. An error can therefore always point at the right line and column.
- **Detect runs before any diagram code is loaded.** The registry holds a small table with one pattern per diagram type, generated from the manifests of the diagram packages ([`registry.gen.ts`](../../mermaid/src/generated/registry.gen.ts)). The first pattern that matches wins.
- **Parse never throws.** A syntax error is a diagnostic in the `ParseResult`. The `mermaid` package turns an error diagnostic into a `MermaidError` for the caller. The language service reads the same diagnostics to underline errors in an editor.
- **The model is plain data.** It is what the parser hands to the layout: nodes, edges, labels, in source order. It holds no functions and no references to the DOM.
- **Layout does all the measuring.** After layout, every number is known. The renderer makes no decisions about geometry; it writes what the layout computed.
- **A warning is data.** Code in the pipeline never writes to the console. A problem that does not stop the render is reported with `ctx.warn()` and returned to the caller in `RenderResult.warnings`.

The contract that every diagram type implements is the `DiagramPlugin` interface in [`core/src/pipeline/types.ts`](../../core/src/pipeline/types.ts). Its core is three functions:

```ts
interface DiagramPlugin<M = unknown, L = unknown> {
  readonly id: string;
  detector(text: string, config?: Readonly<Record<string, unknown>>): boolean;
  readonly layoutKind: 'graph' | 'custom';
  parse(text: string, ctx: DiagramParseContext): ParseResult<M, AstNode> | LeanParseResult<M>;
  layout?(model: M, ctx: RenderContext): L;
  render(model: M, layout: L, ctx: RenderContext, w: SvgWriter): void;
  // and optional members: formats, configDefaults, theme, labels, icons, ascii, …
}
```

`M` is the diagram's model type and `L` its layout type. [`diagram-pie/src/plugin.ts`](../../diagram-pie/src/plugin.ts) is a short, complete example.

## One render call

The public API is in the `@mermaid-js/mermaid-base` package. The `mermaid` package is that API with every first-party diagram type registered. `render()` has two halves. The first half, `prepare()`, is asynchronous: it loads whatever the text needs. The second half, `renderSync()`, is synchronous: it draws with what is loaded. An application that must draw without waiting can call `prepare()` or `preload()` ahead of time and `renderSync()` later.

```mermaid
sequenceDiagram
  participant App as Your code
  participant API as mermaid API object
  participant Reg as Registry
  participant Pkg as Diagram package
  participant Core as core
  App->>API: render(id, text)
  API->>Core: preprocess(text)
  Core-->>API: PreprocessResult
  API->>Reg: detect(text, pre)
  Reg-->>API: type and plugin id
  API->>Reg: load(id)
  Reg->>Pkg: import() on first use
  Pkg-->>Reg: DiagramPlugin
  Reg-->>API: DiagramPlugin
  API->>Core: resolve config
  Core-->>API: ResolvedConfig, frozen
  API->>Pkg: parse(text, ctx)
  Pkg-->>API: ParseResult
  API->>Reg: load layout engine, theme and plugin resources
  Note over App,Core: Everything above may wait for a download. Everything below is synchronous.
  API->>Core: drawDiagram(plugin, model, ctx)
  Core->>Pkg: layout(model, ctx)
  Pkg-->>Core: layout
  Core->>Pkg: render(model, layout, ctx, writer)
  Pkg-->>Core: calls on SvgWriter
  Core-->>API: svg, width, height
  API-->>App: RenderResult
```

What to know about this flow:

- **An API object owns its state.** `createMermaid()` returns an object with its own registry and its own defaults. The default export of `mermaid` is one such object. Two objects in one page do not affect each other.
- **The registry loads lazily.** For each first-party diagram type it holds a loader, a function that calls `import()`. The diagram package is downloaded the first time a text of that type is rendered. Layout engines, themes and the things plugins need are loaded the same way.
- **The analysis is cached.** The result of detect, config and parse for a text is kept, so `renderSync()` right after `prepare()` does not parse again.
- **The context is made per render.** Before the draw, `mermaid` builds one `RenderContext` with the config, the theme, the text measurer, the layout engine, the id prefix and the warning sink. Layout and render receive nothing else.
- **`RenderResult` is plain data:** `svg`, `diagramType`, `width`, `height` and `warnings`.

The DOM is touched only at the edge. `mermaid.run()` and `mermaid.mount()` are the DOM adapter ([`mermaid-base/src/dom.ts`](../../mermaid-base/src/dom.ts)). They find the diagram elements in a page, call `prepare()` and `renderSync()`, and insert the string.

The code for this section is in [`mermaid-base/src/api.ts`](../../mermaid-base/src/api.ts), [`prepare.ts`](../../mermaid-base/src/prepare.ts) and [`draw.ts`](../../mermaid-base/src/draw.ts) in the same folder, and [`core/src/pipeline/draw.ts`](../../core/src/pipeline/draw.ts).

## Packages and import rules

The pipeline is spread over six kinds of package. Each may import only from the ones below it.

```mermaid
flowchart TD
  max["mermaid-max"] --> mermaid["mermaid"]
  max --> base["mermaid-base"]
  mermaid --> base
  mermaid --> core["core"]
  mermaid --> diagram["diagram-*"]
  base --> core
  base --> shared["shared"]
  diagram --> core
  diagram --> shared
  shared --> core
```

| Rule | Reason |
| --- | --- |
| `core` imports nothing outside itself. | Core is loaded on every page that uses Mermaid. It must stay small and must run anywhere, so it can have no dependency that it does not control. |
| `shared` imports only `core`. | `shared` holds helpers for diagram packages. It sits between them and core and depends on nothing else. |
| A `diagram-*` package imports only `@mermaid-js/core` and subpaths of `@mermaid-js/shared`. It never imports another diagram package or a package from npm. | Each diagram type is a separate download. If one diagram package imported another, rendering one type would load two. Code that two types need moves to `shared`, or to `core` when every type needs it. |
| `shared` has no root entry. A diagram imports one subpath, such as `@mermaid-js/shared/svg/route`. | Bundlers split the code by file. A single entry that re-exports everything would make every diagram load all of `shared`. |
| `mermaid-base` imports only `core` and subpaths of `shared`. | It holds the public API, the registry and the DOM adapter without any diagram type, so an application can install only the diagram packages it needs. |
| `mermaid` imports only `mermaid-base`, `core` and `diagram-*`, never `shared`. | Code in `shared` must arrive together with a diagram that uses it, not with the entry point. |
| `mermaid-max` imports only `mermaid`, `mermaid-base`, `plugin-*` and `layout-*`, never `shared`. | It is `mermaid` with the first-party plugins and the layouts `elk`, `tidy-tree` and `grid` registered as lazy loaders, and it adds no code of its own to the pipeline. `layout-tala` is private and not published, so `mermaid-max` does not register it. |
| A relative import stays inside its package. | A package is used through its public entries. Reaching into another package's `src` would bypass them. |
| In a diagram package, code that the `./language` entry reaches (`src/parser/`, `src/facet/`, `src/language.ts`) never imports the layout, the renderer or the plugin object. | An editor needs the parser, not the renderer. This keeps the editor bundle small. |

The ESLint rule `mermaid/import-boundaries` in [`tools/eslint-plugin/index.ts`](../../../tools/eslint-plugin/index.ts) enforces every row of this table. A forbidden import is a lint error, with the reason in the message.

The optional packages (`plugin-*`, `layout-elk`, `layout-grid`, `layout-tidy-tree`, `layout-tala`) build on core's types and are registered by the application. Of the packages above, only `mermaid-max` imports them.

## No DOM, no clock, no global config

`core`, `shared` and every `diagram-*` package follow four restrictions. ESLint enforces each of them ([`eslint.config.js`](../../../eslint.config.js)).

- **No DOM.** The code uses no browser global such as `document` or `window`, and no `node:` module. What it needs from its environment arrives as a parameter.
- **No clock.** The code never calls `Date.now()` or `new Date()` without arguments. A diagram that needs the current time, such as a Gantt chart with a `today` marker, reads `ctx.now`. The `mermaid` API reads the clock once per call, or takes the instant from `RenderOptions.now`.
- **No global config.** There is no `getConfig()`. The resolved config is in `ctx.config`.
- **No console.** Problems are diagnostics and warnings in the result.

Two more rules protect the same property. Diagram, layout and plugin packages keep no changing state at module level (no top-level `let` or `var`), because it would survive from one render to the next. Strings are never ordered with `localeCompare`, because its result depends on the machine's locale.

What this buys:

- **The same code runs everywhere.** A render works in Node, in Deno, in a web worker and in a browser, with no DOM emulation. The unit tests run in plain Node for that reason.
- **The same input gives the same output.** A stage is a function of its arguments, so there is nothing else that could change the result. With `initialize({ deterministic: true })`, text is measured from built-in tables and the SVG is identical byte for byte on every machine. Tests compare output as strings, and a server render matches a client render.
- **Renders do not interfere.** Two diagrams with different config can be rendered at the same time, because no render writes anything that another one reads.

> **If you know v12:** there is no `mermaidAPI` object and no diagram "db" that keeps state between calls. A diagram does not draw with d3 into a live document. It computes a layout as data and writes the SVG as a string.

## Config and themes

### Config is resolved once

The config of a render comes from several sources. They are merged in a fixed order, and a later source overrides an earlier one.

```mermaid
flowchart LR
  d1["Core defaults"] --> d2["Diagram section defaults"]
  d2 --> d3["initialize()"]
  d3 --> d4["Front matter config"]
  d4 --> d5["Directives, in source order"]
  d5 --> out["ResolvedConfig<br/>frozen"]
```

The result is a `ResolvedConfig`: a deeply frozen object ([`core/src/config/resolve.ts`](../../core/src/config/resolve.ts)). It is built once, after detection and before parsing, and the same object is passed to parse, layout and render. No stage can change it, and no stage needs to ask where a value came from.

Some keys, such as `securityLevel`, can be set only by the application through `initialize()`. Diagram text cannot set them; an attempt is dropped with a warning.

The config types and defaults are generated from one schema, [`core/schema/config.schema.yaml`](../../core/schema/config.schema.yaml). A diagram package contributes the defaults of its own section (`configDefaults` on its plugin object). A plugin or layout engine can add its own keys.

### Themes are variables

A theme is a set of named values, the theme variables: colours, stroke widths, font sizes. A theme spec in [`core/src/theme/specs`](../../core/src/theme/specs) gives a few base values and rules that derive the rest. The author's `themeVariables` override them.

For each render, `mermaid` creates one `Theme` object and puts it in `ctx.theme`. A renderer asks it for values by name:

```ts
const fill = ctx.theme.color('mainBkg');
const size = ctx.theme.number('fontSize');
```

The rule for diagram code is: never test the theme name. Every difference between two themes is a difference in a theme variable. If the dark theme needs a thicker line in your diagram, add a variable for the line width and give it a different value per theme. A diagram type declares the variables that only it uses in its own table (`theme` on its plugin object, see [`diagram-pie/src/theme`](../../diagram-pie/src/theme)). With this rule, a new theme works for every diagram type without a change to any of them.

The default theme is part of core. Each other theme is a file of its own that is loaded when a diagram asks for it.

## Measuring text without a DOM

Layout needs the width and height of every label before anything is drawn. Mermaid does not put text into a document to measure it. Layout code measures through the `Measurer` interface in [`core/src/text/measurer.ts`](../../core/src/text/measurer.ts), which it finds in `ctx.measurer`:

```ts
interface Measurer {
  width(text: string, font: FontKey, style: StyleBits): number;
  metrics(font: FontKey): VerticalMetrics;
  readonly id: string;
}
```

There are two implementations:

- **The table measurer** is in core. It adds up character widths from tables that were generated from font files and are stored in the source ([`core/src/text/metrics.ts`](../../core/src/text/metrics.ts)). It needs nothing from its environment. It is used in Node and in workers, and everywhere when the application sets `deterministic: true`.
- **The canvas measurer** is in the `mermaid-base` package ([`mermaid-base/src/measurer.ts`](../../mermaid-base/src/measurer.ts)). In a browser it measures with the canvas `measureText` function, so it gives the true width in the font the page uses. It still does not insert anything into the page.

An application can also pass its own measurer.

Diagram code rarely calls the measurer directly. `layoutLabel()` in [`core/src/text`](../../core/src/text) takes a label as written, handles Markdown, entities and line wrapping, and returns a `LabelBox`: the lines, their sizes and the baseline. The renderer later hands the same `LabelBox` to the `SvgWriter`, so the text is drawn exactly where the layout assumed it would be.

## Layout

A plugin states how it is laid out with `layoutKind`.

- **`'custom'`**: the diagram computes all positions itself. Pie, sequence and Gantt diagrams work this way. Their `layout` function returns a type of their own, such as `PieLayout`.
- **`'graph'`**: the diagram is a set of nodes, edges and groups, and a layout engine places them. Flowchart, class, state and ER diagrams work this way.

A graph diagram does not call a layout engine by name. Its `layout` function measures every node and label, describes the drawing as a `LayoutGraph`, and calls `ctx.layout(graph)`. It gets back a `LayoutModel`. Both types are plain data and are defined in [`core/src/layout/types.ts`](../../core/src/layout/types.ts).

```mermaid
flowchart LR
  model["Model"] --> build["Diagram layout step<br/>measures every box"]
  build -- "LayoutGraph" --> engine{"ctx.layout"}
  engine --> layered["layered<br/>built into core"]
  engine --> lazy["tree, compass, swimlane<br/>core, loaded on first use"]
  engine --> ext["elk, grid, tidy-tree, tala<br/>separate packages, registered"]
  layered -- "LayoutModel" --> draw["Render"]
  lazy -- "LayoutModel" --> draw
  ext -- "LayoutModel" --> draw
```

- A `LayoutGraph` holds the direction, the nodes with their measured sizes, the edges, the groups and the spacing.
- A `LayoutModel` holds the total size, the centre and size of every node and group, and the route points of every edge.
- A layout engine is a function from one to the other: `type LayoutEngine = (graph: LayoutGraph, ctx?: LayoutContext) => LayoutModel`. An engine never measures text and never sees the diagram's model.

Which engine `ctx.layout` calls is decided by the `layout` config key, or by the diagram type's own default (`layoutEngine` on its plugin object) when the key is not set.

- `layered` is the default. It is part of core and is always available.
- `tree`, `compass` and `swimlane` are also in core ([`core/src/layout`](../../core/src/layout)), but each is a separate chunk that is loaded the first time a diagram uses it.
- `elk`, `grid`, `tidy-tree` and `tala` are packages of their own: [`layout-elk`](../../layout-elk), [`layout-grid`](../../layout-grid), [`layout-tidy-tree`](../../layout-tidy-tree) and [`layout-tala`](../../layout-tala). The application registers them with `registerLayoutLoaders()`. An engine like ELK is large, so it is downloaded only when a diagram names it. If a diagram names an engine that is not registered, the default engine draws it and the result carries a warning.

Because the contract is data on both sides, an engine can be tested without a diagram, and a new engine works for every graph diagram. The [Layout maker's guide](./layout-makers-guide.md) shows how to write one.

## Producing SVG

A renderer does not build markup from strings. It calls methods on the `SvgWriter` that it receives ([`core/src/svg/writer.ts`](../../core/src/svg/writer.ts)):

```ts
w.open('g', { class: 'node' });
w.leaf('rect', { x, y, width, height, fill: ctx.theme.color('mainBkg') });
w.label(box, cx, cy);
w.close();
```

The writer is the only code that produces markup. The reasons:

- **Safety.** The writer accepts only the elements and attributes on its allow-list, and it escapes all text and attribute values. Diagram text comes from users and may be hostile; a renderer that joined strings would have to get the escaping right in every place. Values that are written without escaping, such as colours, URLs and style text, have their own types (`SafeColor`, `SafeUrl`, `StyleText` and others). Only core's checking functions (`checkColor`, `checkUrl`, `px`, `pathBuilder` and others) can create a value of such a type, and a lint rule forbids casting to them.
- **One format.** Numbers, attribute order and escaping are the same in every diagram type, so output is stable and comparable.
- **Two backings behind one interface.** Normally the writer appends to a string as the renderer calls it, which is the fastest way. When a registered plugin wants to change the drawing after it is rendered, the writer builds a small tree instead, hands it to the plugin and then writes it out. The renderer does not know which one it has, and both produce the same bytes for the same calls.

The renderer writes the whole document, including the root `<svg>` element. Helpers that most renderers use for that, for edges and for arrowheads are in `@mermaid-js/shared/svg/*`.

## Text output

SVG is the default output format. Some diagram types can also be drawn as text in character cells, for terminals and plain-text documents:

```ts
const { text } = await mermaid.render('id', 'flowchart LR\n  A --> B', { format: 'ascii' });
```

Text output reuses the pipeline up to and including layout. The layout runs with a different unit profile and measurer in the context: lengths are in character cells instead of pixels. Then the diagram's `ascii` function takes the place of `render` and returns a string. The drawing kit for it is [`core/src/ascii`](../../core/src/ascii).

A diagram package that supports text output lists `ascii` in the `formats` of its manifest and ships the code as a separate `./ascii` entry. Both the entry and core's kit are loaded only when a caller asks for `format: 'ascii'`, so an SVG render never pays for them. `mermaid.supportsFormat(type, 'ascii')` says whether a type has text output.

## Where plugins attach

Everything outside core's own code is a plugin of one of three kinds. All three attach through the registry of an API object.

| Kind | What it adds | How it is registered |
| --- | --- | --- |
| Diagram plugin | A diagram type: a `DiagramPlugin` object. The first-party `diagram-*` packages are diagram plugins that `mermaid` registers itself. | `registerPlugins()` |
| Layout plugin | One or more layout engines for graph diagrams. | `registerLayoutLoaders()` |
| Extension plugin | Hooks that run for every diagram type: `postParse`, `postLayout`, `postRender` and, in a page, `afterMount`. An extension can also supply inline boxes for label text (math), icons, or a different way to draw outlines (the hand-drawn look). | `registerPlugins()` |

A plugin package describes itself in the `mermaid` key of its `package.json`, the manifest. The manifest lets tools find and load plugins without running them: `@mermaid-js/plugin-autoload` reads it in Node, and the `mermaid` command line tool reads it for its `--plugin` and `--autoload` options.

Plugins follow the same loading rule as everything else. Registering a plugin is cheap. What it needs to do its work, such as a math engine or an icon pack, is loaded when a diagram uses the feature.

The [Plugin maker's guide](./plugin-makers-guide.md) covers the contracts in full.

## Size and speed budgets

Bundle size and render speed are design constraints in this codebase. Both have limits, and CI enforces them.

**What is measured**

- **Core size.** Everything the `mermaid` entry loads before any diagram is drawn: the public API, the registry, the detection table and `@mermaid-js/core`. It is measured minified and gzipped.
- **Loaded size.** Core plus what a page downloads to render one flowchart. This is what a typical first render costs.
- **Render speed.** The benchmark in [`packages/bench`](../../bench) renders a corpus of diagrams and times each stage (parse, measure, layout, serialise). It compares the result with Mermaid 12 and with the previous results for the same stage.
- **Entry sizes that must stay separate.** The `./language` entry of a diagram package must not contain rendering code, and text output must not be part of an SVG render.

The size limits are in [`mermaid/size-budget.json`](../../mermaid/size-budget.json). A unit test checks the core size, and the `Bench gates` job checks the loaded size on every pull request that changes code. The same job renders the corpus and reports how the pull request changes the CPU instruction count of a render compared with its base. The full speed benchmark runs in a browser every night and before a release.

**Why core is kept small**

Core is the part that every page pays for, whatever it draws. A page with one pie chart should not download the flowchart parser, a layout engine it does not use, or ten themes. So core holds only what is needed before the diagram type is known and what every type shares, and it has no third-party dependencies.

**Why the rest loads lazily**

```mermaid
flowchart TD
  subgraph first["Loaded with the mermaid entry"]
    api["Public API and registry"]
    detect["Detection table"]
    corelib["core: preprocess, config, default theme, text, layered layout, SvgWriter"]
  end
  subgraph later["Loaded on first use"]
    pkg["A diagram package"]
    ascii["Its text output entry"]
    themes["Other themes"]
    engines["Other layout engines"]
    plug["What a plugin needs, for example a math engine"]
  end
  first --> later
```

A diagram type, a layout engine, a theme and a plugin's heavy parts are each needed by some diagrams and not by others. Each is therefore a chunk of its own behind an `import()`, and the cost of a feature is paid only by the diagrams that use it. Several rules on this page exist to keep it that way: the import rules stop one chunk from pulling in another, `shared` has no root entry so that a diagram loads single files from it, and detection uses a generated table so that finding the type loads no diagram code.

**What this means for a change**

- Before you add code to core, ask whether every diagram type needs it. If not, it belongs in the diagram package or in `shared`.
- A new runtime dependency in a published package needs agreement from the maintainers first. `pnpm check:deps` rejects one in `core` and in the `diagram-*` packages.
- If a change exceeds a limit, CI fails. The fix is to make the change smaller or to move code behind a lazy load. Do not raise a limit to make a pull request pass; the maintainers decide on limits.
- Tests that measure time compare ratios, never absolute times, because CI machines differ in speed.

## Where to read next

- [Repository layout](./repo-layout.md): which folder is what.
- [Contributing](./contributing.md): set-up, checks and the pull request process.
- [Adding a new diagram](./new-diagram.md): a diagram package from the first file to the last test.
- [Writing a diagram parser](./new-diagram-parser.md): the parser kit, lexers, diagnostics and the language entry.
- [Layout maker's guide](./layout-makers-guide.md): writing a layout engine.
- [Plugin maker's guide](./plugin-makers-guide.md): extension plugins and how plugins are found.
- [Adding a new shape](../adding-new-shape.md): node shapes for graph diagrams.
- [Testing](./testing.md): the kinds of test and when each is needed.
