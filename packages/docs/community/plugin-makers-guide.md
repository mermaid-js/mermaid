---
description: 'How to write a Mermaid plugin: the kinds of plugin, the contract each must satisfy, the lifecycle hooks, registration and lazy loading, with complete examples.'
---

# Plugin maker's guide

This guide is for someone who wants to write a plugin for Mermaid, either to contribute it to this repository or to publish it from their own. It assumes you know TypeScript. It does not assume you know this codebase.

A plugin is a plain object (or a package that exports one) that you hand to a `mermaid` API object. Mermaid never finds or enables a plugin by itself, and diagram text can never turn one on. The page or program that calls Mermaid registers it.

For how a render moves through the code, read [architecture.md](./architecture.md). For where each package lives, read [repo-layout.md](./repo-layout.md).

## The three kinds of plugin

| Kind | What it adds | Contract type | Registered with |
| --- | --- | --- | --- |
| Diagram plugin | A new diagram type: its detector, parser, layout and renderer | `DiagramPlugin<M, L>` | `registerPlugins` |
| Layout engine | A new way to place the nodes and route the edges of graph diagrams | `LayoutEngine`, wrapped in a `LayoutLoader` | `registerPlugins` (or v12's `registerLayoutLoaders`) |
| Extension plugin | Behaviour for every diagram type: drawing math or icons in labels, sketching outlines, binding click handlers, reading the layout | `ExtensionPlugin` | `registerPlugins` |

The types are exported from two packages:

- `mermaid` exports `DiagramPlugin`, `ExtensionPlugin`, `LayoutLoader`, `LazyDiagram`, `ManifestPlugin`, `ExternalDiagram`, `HookContext`, `LaidOut`, `PluginManifest`, `Resource`, `Warning`, `RenderResult` and the error classes. See [`packages/mermaid-base/src/exports.ts`](../../mermaid-base/src/exports.ts).
- `@mermaid-js/core` and its subpaths export everything a plugin calls or builds: the layout types (`@mermaid-js/core/layout`), the SVG writer and its checked value constructors (`@mermaid-js/core/svg`), label layout and the measurer types (`@mermaid-js/core/text`), the parser kit (`@mermaid-js/core/parser-kit`) and the config fragment type (`@mermaid-js/core/config`).

The existing extension packages show which parts of the extension contract a real plugin uses:

| Package | What it does | Parts of `ExtensionPlugin` it uses |
| --- | --- | --- |
| [`plugin-math`](../../plugin-math) | Typesets `$$…$$` in labels | `inline` (a delimiter pair), `resources` |
| [`plugin-icons`](../../plugin-icons) | Draws `fa:fa-…` in labels and icons outside labels | `inline` (a pattern), `glyphs`, `postRender`, `resources`, `claims` |
| [`plugin-hand-drawn`](../../plugin-hand-drawn) | Sketches node, group and edge outlines | `outline`, `postLayout`, `config` |
| [`plugin-interactions`](../../plugin-interactions) | Binds click callbacks, menus and hover highlights in the mounted diagram | `postParse`, `afterMount`, `claims`, `config` |
| [`plugin-html-labels`](../../plugin-html-labels) | Draws labels as HTML in the mounted diagram | `label`, `resources`, `afterMount`, `config` |
| [`plugin-autoload`](../../plugin-autoload) | Not an extension. A Node helper that registers the plugins your `package.json` lists | none; it reads plugin manifests |

## The diagram plugin contract

A diagram plugin implements `DiagramPlugin<M, L>` from [`packages/core/src/pipeline/types.ts`](../../core/src/pipeline/types.ts). `M` is the type of its model (what the parser produces) and `L` the type of its layout (what the renderer draws from).

```ts
interface DiagramPlugin<M = unknown, L = unknown> {
  readonly id: string;
  readonly configSection?: string;
  readonly aliases?: readonly string[];
  detector(text: string, config?: Readonly<Record<string, unknown>>): boolean;
  readonly formats?: readonly ('svg' | 'ascii')[];
  readonly layoutKind: 'graph' | 'custom';
  readonly layoutEngine?: { readonly default: string; readonly aliases?: Readonly<Record<string, string>> };
  readonly configDefaults?: Readonly<Record<string, unknown>>;
  readonly theme?: DiagramThemeTable;
  parse(text: string, ctx: DiagramParseContext): ParseResult<M, AstNode> | LeanParseResult<M>;
  readonly leanParse?: boolean;
  resources?(parse: ParseOutput<M>, config: ResolvedConfig): readonly Resource[];
  labels?(model: M): readonly string[];
  icons?(model: M): readonly DiagramIcon[];
  layout?(model: M, ctx: RenderContext): L;
  render(model: M, layout: L, ctx: RenderContext, w: SvgWriter): void;
  ascii?: AsciiHook<M, L>;
}
```

| Member | Required | What it is for |
| --- | --- | --- |
| `id` | yes | The plugin id. It is also the name of the config section that holds the plugin's options, unless `configSection` names another. A first-party id or type name is refused unless you register with `{ replace: true }` |
| `detector(text, config)` | yes | Returns true when the text is this diagram type. It gets the text with front matter, directives and `%%` comments removed. Third-party detectors run after every first-party one, so a first-party type always wins |
| `layoutKind` | yes | `'graph'` when the plugin builds a `LayoutGraph` and calls `ctx.layout(graph)`, so that a layout engine places it. `'custom'` when the plugin computes its own layout |
| `parse(text, ctx)` | yes | Turns the whole source into a model, an AST and diagnostics. It never throws. Every range is an offset into `text` |
| `render(model, layout, ctx, w)` | yes | Writes the whole `<svg>` document through the `SvgWriter` |
| `layout(model, ctx)` | no | Measures and places. Its result is passed to `render`. Without it, `render` gets `undefined` |
| `formats` | no | The output formats the plugin can draw. `['svg']` when absent |
| `ascii(model, layout, ctx)` | no | Returns the text drawing as a string. A plugin that declares `'ascii'` can also supply this function through its lazy text entry |
| `configDefaults` | no | The defaults of the plugin's config section |
| `configSection` | no | The config section, when it is not `id` |
| `layoutEngine` | no | For a graph diagram: the engine it uses when no config sets `layout`, and aliases that map other `layout` names to engines |
| `theme` | no | The plugin's own theme variables, as plain data |
| `resources(parse, config)` | no | Other things `prepare()` must load for this diagram. Mermaid loads the `diagram`, `layout` and `theme` kinds it returns |
| `labels(model)`, `icons(model)` | no | Every label text and icon name the layout will draw. Extensions read these to decide what to load. Without `labels`, an extension has to scan every string in the model |
| `leanParse` | no | Says that `parse` honours `ctx.lean` and returns a `LeanParseResult` without an AST when only the drawing reads the result |
| `aliases` | no | Other names for the plugin |

A text hook receives a `TextRenderContext`. When the caller asks for `styled: true`, use
`ctx.styleCells?.(x, y, width, owner)` to mark a horizontal span as you draw it. Coordinates
and widths are in terminal cells. An owner may carry a role, a zero-based series index, and
foreground, background, bold or italic styling. Later marks replace earlier ones on the same
cells. To give an authored zero-width space (U+200B) its own style, mark a width of zero at
its column. Mark consecutive zero-width spaces in text order. Return the same text in both
modes. For an existing string hook, a styled call returns one literal run per nonempty
unmarked row and an empty array for each blank row.

`parse` returns the shape defined in [`packages/core/src/parser-kit/result.ts`](../../core/src/parser-kit/result.ts): `model`, `diagnostics`, and for a full parse `ast`, `symbols` and `statements`. The model must be plain data that `structuredClone` can copy.

`layout` and `render` receive one `RenderContext`. It is created for each render and is read-only apart from `warn`. The members a plugin uses most:

| Member | What it gives |
| --- | --- |
| `config` | The resolved, frozen config for this render |
| `measurer` | Text measurement: `width(text, font, style)` and `metrics(font)`. This is the only way to size text |
| `theme` | Theme values: `color(name)`, `value(name)`, `number(name)`, `font()` and others |
| `units` | The unit profile: pixels for SVG, character cells for text output |
| `layout(graph)` | The layout engine chosen by the `layout` config key, for graph diagrams |
| `idPrefix` | The prefix every id in the output must start with |
| `now` | The instant to treat as now, in milliseconds since the epoch |
| `limits` | The integrator's resource limits |
| `inline`, `icon` | What the registered extensions offer for label spans and for icons outside labels |
| `warn(warning)` | Reports a problem that does not stop the render |

Writing a whole diagram type (parser, model, layout, renderer, fixtures, conformance tests) is covered step by step in [new-diagram.md](./new-diagram.md) and [new-diagram-parser.md](./new-diagram-parser.md). The [minimal diagram plugin](#a-minimal-diagram-plugin) below shows only the contract.

## The layout engine contract

A layout engine is one synchronous function:

```ts
type LayoutEngine = (graph: LayoutGraph, ctx?: LayoutContext) => LayoutModel;
```

It receives a graph whose nodes, edge labels and group titles are already measured, and it returns a position for every node and group and a route for every edge. It never measures text and never touches the DOM.

You register it under one or more layout names with a `LayoutLoader`, defined in [`packages/mermaid-base/src/registry.ts`](../../mermaid-base/src/registry.ts):

| Member | Required | What it is for |
| --- | --- | --- |
| `name` | yes | The value of the `layout` config key that selects the engine, for example `elk` or `elk.stress` |
| `loader()` | yes | Returns a promise of the engine, or of a module that holds it as `layout` or `default`. Mermaid calls it the first time a diagram names the layout |
| `config` | no | A config fragment with the engine's own keys. Mermaid knows the keys from registration on, before the engine loads |
| `extension` | no | An extension plugin that runs only on renders this layout lays out. It may have hooks and a `config`. It may not have `claims`, `inline`, `glyphs` or `resources` |
| `supports` | no | Graph features the engine honours beyond the plain graph. The one known value is `'pin'` |

The input and output types, what an engine must guarantee, and a walk through `packages/layout-elk` are in the [layout maker's guide](./layout-makers-guide.md).

## The extension plugin contract

An extension implements `ExtensionPlugin` from [`packages/core/src/pipeline/extensions.ts`](../../core/src/pipeline/extensions.ts). Only `id` is required. Add the parts you need.

```ts
interface ExtensionPlugin<El = unknown, R = unknown> {
  readonly id: string;
  postParse?(ast: AstNode, ctx: HookContext): AstNode;
  postLayout?(laidOut: LaidOut, ctx: HookContext): LaidOut;
  postRender?(tree: SvgTree, ctx: HookContext): void;
  afterMount?(el: El, result: R, state: Record<string, unknown>, mount?: MountContext): void;
  readonly claims?: readonly ExtensionClaim[];
  readonly inline?: readonly InlineProvider[];
  readonly label?: LabelProvider;
  readonly glyphs?: GlyphProvider;
  readonly resources?: ExtensionResources;
  readonly outline?: OutlineDrawer;
  readonly config?: ConfigFragment;
}
```

`mermaid` exports the type as `ExtensionPlugin<Element, RenderResult>`, so `afterMount` gets a DOM element and the render result.

| Part | Use it to | What it costs on every render |
| --- | --- | --- |
| `postParse(ast, ctx)` | Read what the diagram text says, for example click callbacks. Return the AST for the next extension's hook | The full parse. For a diagram plugin that sets `leanParse: true`, a draw without this hook can skip building the AST and omit `data-ast`; with this hook, every render builds the AST and writes `data-ast` by default (plugins without `leanParse` build the AST and write `data-ast` by default too; setting `output.dataAst: false` suppresses `data-ast` in either case, including when `postParse` is active) |
| `postLayout(laidOut, ctx)` | Read or adjust positions. Check `laidOut.kind` and `laidOut.diagram` first | Little |
| `postRender(tree, ctx)` | Edit the drawn SVG as a tree (`find`, `getAttr`, `setAttr`, `append`, `remove`) | The tree writer. Without this hook the writer streams a string. With it, every render builds a tree, and core checks the whole output again afterwards |
| `afterMount(el, result, state, mount)` | Bind handlers or add DOM once the SVG is in the page | Nothing until the diagram is mounted |
| `inline` | Draw a span of a label, found by a delimiter pair or a regular expression, as a measured SVG box | A search of each label |
| `label` | Lay out a whole label yourself and return its box | One call for each label |
| `glyphs` | Draw an icon that a diagram places outside a label | One call for each icon |
| `outline` | Draw node, group and edge outlines another way | One `active` call, then one `draw` call for each outline while active |
| `resources` | Load an engine or data lazily, only for diagrams that need it | One synchronous `missing()` call in `prepare()` and one before each draw |
| `config` | Own config keys, their defaults, aliases of older keys, and theme variables | Nothing |
| `claims` | Say that you handle a feature (`callbacks`, `menus`, `icons`, `hover`, `html-labels`), so that diagrams do not warn that it is ignored | Nothing |

Hooks get a `HookContext`: the render's `RenderContext` plus two fields.

- `diagram` is the id of the diagram plugin being drawn, for example `flowchart`.
- `state` is an object that belongs to your extension for this one render. `afterMount` gets the same object as its third argument. Use it to pass what one part finds to another part.

`postLayout` receives and returns a `LaidOut`:

```ts
type LaidOut =
  | { readonly kind: 'graph'; readonly diagram: string; readonly units: 'px' | 'cell'; readonly layout: LayoutModel }
  | { readonly kind: 'custom'; readonly diagram: string; readonly units: 'px' | 'cell'; readonly layout: unknown };
```

A graph diagram carries the shared `LayoutModel`. A diagram with `layoutKind: 'custom'` carries its own layout type, which your hook cannot know unless it was written for that diagram. Return the same `kind`, `diagram` and `units` you were given, or the render fails.

The providers return plain data:

- An inline or label provider returns an `InlineBox`: `{ width, height, baseline, node }` in pixels, where `node` is an `SvgFragment` drawn with the box's top-left corner at the origin. It returns `undefined` to decline, and the text is then drawn as written.
- A glyph provider returns an `SvgFragment` fitted into the square it was asked for, `'pending'` while its data is still loading, `null` when the name does not resolve, or `undefined` for a name it leaves to other extensions.
- An outline drawer writes `<g>` groups and `<path>` leaves into the sink it is given and returns `true`, or returns `false` to let the plain element be written.

An `SvgFragment` is `{ tag, attrs?, children? }`. Values that the writer emits without escaping (colours, transforms, lengths, path data, style text) have branded types. Make them with the functions in `@mermaid-js/core/svg` such as `checkColor`, `px`, `translate` and `pathBuilder`. Do not cast a string to one of these types.

## The lifecycle of one render

`render(id, text)` runs in two phases. `prepare` is asynchronous and loads everything. The draw is synchronous. `renderSync(text)` runs only the draw and throws `NotLoadedError` if something is missing.

```mermaid
sequenceDiagram
    participant App as Calling code
    participant API as mermaid
    participant D as Diagram plugin
    participant E as Extensions
    participant L as Layout engine
    App->>API: render(id, text)
    Note over API,L: prepare, asynchronous
    API->>D: detector(text)
    API->>D: loader() for a lazy diagram
    API->>D: parse(text, ctx)
    API->>E: resources.missing(parse, request)
    API->>E: resources.load(resource)
    API->>L: loader() for the layout the config names
    Note over API,L: draw, synchronous
    API->>E: resources.missing(parse, request) again
    API->>E: postParse(ast, ctx)
    API->>D: layout(model, ctx)
    D->>E: label.box, then inline box, for each label
    D->>L: ctx.layout(graph)
    L-->>D: LayoutModel
    API->>E: postLayout(laidOut, ctx)
    API->>E: outline.active(ctx)
    API->>D: render(model, layout, ctx, writer)
    D->>E: glyphs.glyph and outline.draw while drawing
    API->>E: postRender(tree, ctx)
    API-->>App: RenderResult with svg and warnings
    App->>API: run, mount or result.bindFunctions(el)
    API->>E: afterMount(el, result, state, mount)
```

The steps, in order:

1. **Registration.** Mermaid checks the plugin's shape once: an extension's `id`, its providers, its `resources` and its config fragment. A plugin with the wrong shape throws `TypeError` at registration. This is the one place a plugin problem is thrown at the caller as a plain error.
2. **Detect.** Mermaid runs detectors in a fixed order: first-party types, then plugins discovered through the CDN queue (`globalThis.mermaidPlugins`) in the order the page queued them, then plugins registered explicitly through `registerPlugins` (including `autoload`, which calls `registerPlugins` in package-name order), in call order. The first detector that returns true wins. A detector receives cleaned text and must be fast and pure, because it runs for every text that no earlier detector claimed.
3. **Load the diagram.** For a lazy diagram, Mermaid calls its `loader()` once and keeps the result.
4. **Parse.** `parse(text, ctx)` gets the frozen config, the preprocess result, the integrator's limits and the `claims` of the registered extensions. It returns diagnostics and never throws. A diagnostic with severity `error` rejects the render. One with severity `warning` becomes a warning on the result.
5. **Load resources.** Mermaid asks each extension's `resources.missing(parse, request)` what this diagram still needs and calls `load` for each answer. It also loads the layout engine the config names and the theme. `missing` is synchronous and must be pure, because it is called again before every draw.
6. **`postParse`.** Each extension with this hook gets the AST, in hook order. The returned AST goes to the next extension's hook. It does not change what is drawn: the diagram draws from its model.
7. **Layout.** The diagram's `layout` measures its text through `ctx.measurer`. While it lays out a label, core asks the extensions' `label` providers for the whole label, in hook order, and the first box wins. If none takes the label, core finds spans for the `inline` providers. A graph diagram then calls `ctx.layout(graph)`, which runs the layout engine.
8. **`postLayout`.** Each extension gets the `LaidOut` value and returns it, changed or not. The diagram's renderer draws from what the last hook returned.
9. **Render.** The first registered extension that has an `outline` drawer is asked once, through `active(ctx)`, whether it applies to this render. Then the diagram's `render` writes the SVG. During it, `glyphs.glyph` is called for each icon outside a label and `outline.draw` for each outline.
10. **`postRender`.** Each extension with this hook edits the tree in place. After the last one, core checks the whole output against the allow-list again.
11. **Result.** `render` resolves with `{ svg, diagramType, width, height, warnings }`. When any extension has `afterMount`, the result also has `bindFunctions`.
12. **`afterMount`.** `run()`, `mount()` and `result.bindFunctions(el)` call it after the SVG is in the page. `render()` alone never calls it, because `render()` returns a string and touches no DOM.

Hook order between extensions is fixed: extensions discovered through the CDN queue (`globalThis.mermaidPlugins`) in the order the page queued them, followed by extensions registered explicitly through `registerPlugins` (including `autoload`, which registers them in package-name order), in registration order. Registering an id again replaces the earlier extension and keeps its place.

Text output (`format: 'ascii'`) runs `postParse` and `postLayout`, with `laidOut.units === 'cell'`. It never asks `inline`, `label`, `glyphs` or `outline`, and never runs `postRender` or `afterMount`. A layout loader's `extension` never runs for text output.

### What a plugin must not do

These rules keep the output identical for identical input, and keep the pipeline usable in Node, in a worker and on a server.

- **No DOM in the pure stages.** `detector`, `parse`, `layout`, `render`, a layout engine and every hook except `afterMount` run without a document. In this repository, ESLint rejects browser globals, `node:` imports and `console` in `packages/core`, `packages/shared` and every `packages/diagram-*`. A plugin that needs the browser (as `plugin-html-labels` does to measure HTML) must decline when there is no document and must keep the DOM code out of the parts that tests run in Node.
- **No clock.** Read `ctx.now`. Diagram, shared and core code may not call `Date.now()` or `new Date()` without arguments; the same lint rule set rejects `localeCompare`, because output must not depend on the host locale.
- **No module state.** A top-level `let` or `var` survives between renders and between API objects. The lint rule `mermaid/no-module-state` rejects it in `packages/plugin-*`, `packages/layout-*` and `packages/diagram-*`. Keep per-render data in `ctx.state`. A cache of a pure function, such as a `WeakMap` keyed by an input object or the handle of a lazy `import()`, does not change output and is the one accepted exception; say why in a comment.
- **No global config.** The config arrives as `ctx.config`. It is frozen, so a hook cannot change it.
- **No `console`.** Report problems as warnings (see [Reporting problems](#reporting-problems)).
- **No markup built from strings.** A diagram writes through the `SvgWriter`. An extension returns `SvgFragment` trees. Everything an extension hands to core is checked against the allow-list of tags and attribute names in [`packages/core/src/svg/allowlist.ts`](../../core/src/svg/allowlist.ts). There is no `foreignObject`, no `script` and no `on*` attribute. A fragment off the list fails the render.
- **No casts to the SVG brand types.** The lint rule `mermaid/no-brand-cast` rejects them outside `packages/core/src/svg`.
- **Nothing asynchronous in the draw.** `layout`, `render`, a layout engine, every hook and every provider are synchronous. Anything that has to load is a resource, loaded in `prepare`.
- **Do not change another party's data.** An outline drawer must not change the `attrs` it is given. `Prepared` values and parse results are shared with later renders of the same text.

The lint rules are in [`eslint.config.js`](../../../eslint.config.js) and [`tools/eslint-plugin/index.ts`](../../../tools/eslint-plugin/index.ts). A plugin outside this repository is not linted by them, but the same rules decide whether its output is deterministic.

## Registering a plugin

Registration happens on one API object: the default `mermaid` export, or an object from `createMermaid()`. Each API object has its own registry, so a plugin registered on one is unknown to the others.

```ts
import mermaid, { createMermaid } from 'mermaid';

// Diagrams, extensions and layouts. Resolves when extensions are active; engines load later.
await mermaid.registerPlugins([myDiagram, myExtension, myLayoutLoaders]);

// A separate API object with its own registry and config.
const other = createMermaid();
```

`registerPlugins(plugins, options?)` accepts these shapes, typed as `MermaidPlugin`, and a layout package's `LayoutLoader[]` as one item:

| Shape | How Mermaid recognises it untagged | When its code loads |
| --- | --- | --- |
| A `DiagramPlugin` object | It has `detector`, `parse`, `render` or `layoutKind` | It is already loaded |
| A `LazyDiagram`: `{ id, detector, loader, formats? }` | It has `loader` and an `id` | `loader()` runs on the first render of that type |
| A `FirstPartyDiagramLoader`: `{ id, loader, ascii? }` | It has `loader` and a first-party `id` (on `@mermaid-js/mermaid-base` / `mermaid/slim`, D925) | `loader()` runs on the first render of that type; `ascii()` only on `format: 'ascii'` |
| A `LayoutLoader`: `{ name, loader, config?, extension?, supports? }` | It has `name` and `loader` and no `id` | When a diagram names the layout |
| An `ExtensionPlugin` or `LazyExtension` object | None of the above and no `manifest` | An `ExtensionPlugin` is already loaded; a `LazyExtension` loads when a diagram activates it |
| A `ManifestPlugin`: `{ manifest, load, detector?, loadAscii?, config?, extension? }` | It has `manifest` | A diagram loads on first use, an extension at registration, a layout when a diagram names it |

Tag a plugin with its kind so Mermaid checks it as that kind instead of guessing from its members (D920). `defineDiagram` (for a `DiagramPlugin` or a `LazyDiagram`) and `defineExtension` from `@mermaid-js/core` return the plugin tagged; a layout loader takes `kind: 'layout'`. A tagged plugin that does not meet its kind's contract, or an unknown kind, throws `TypeError` at registration. An untagged object with any diagram member is held to the diagram contract, so a diagram that forgets its detector throws instead of registering as an extension that never runs. The helpers copy the plugin's own properties, so pass a plain object: methods defined on a class, and getters, are not copied.

```ts
import { defineDiagram, defineExtension } from '@mermaid-js/core';

export const box = defineDiagram({ id: 'box', detector, loader: () => import('./entry.js') });
export const budget = defineExtension({ id: 'node-budget', postLayout });
```

The options are `lazyLoad` (default `true`; with `false`, lazy diagrams load during registration) and `replace` (default `false`; with `true`, a diagram may take over a first-party id or type). Both apply to diagrams only.

v12's `registerExternalDiagrams` still works for diagrams and throws `TypeError` naming `registerPlugins` for an extension or a layout; `registerLayoutLoaders` still takes `LayoutLoader[]`.

`createMermaid()` takes no arguments in every tier (`@mermaid-js/mermaid-base`, `mermaid/slim`, `mermaid`, and `@mermaid-js/mermaid-max`, D925). On `@mermaid-js/mermaid-base` and `mermaid/slim`, first-party diagrams (eager plugin objects or lazy `{ id, loader, ascii? }` entries), third-party diagrams, extensions and layouts all register through `registerPlugins()`. See [`packages/mermaid-base/src/slim.ts`](../../mermaid-base/src/slim.ts).

### Lazy loading

A lazy diagram ships two things: a small detector that is loaded with the page, and a loader for the rest.

```ts
await mermaid.registerPlugins([
  {
    id: 'hello',
    detector: (text) => /^\s*hello\b/.test(text),
    loader: () => import('./hello-plugin.js'),
  },
]);
```

The loader may resolve to the plugin itself or to a module that holds it as `diagram`. A bundler puts the imported module in a chunk of its own.

When loaders run:

- A diagram loader runs in `prepare()` or `render()` for the first text its detector claims, or in `preload({ types: ['hello'] })`.
- A layout loader runs in `prepare()` or `render()` for the first graph diagram whose config names the layout, or in `preload({ layouts: ['name'] })`.
- An extension's `resources.load` runs in `prepare()` or `render()` when `missing()` reports the resource.

`renderSync()` loads nothing. If something is missing it throws `NotLoadedError`, whose `missing` array lists each resource as `{ kind, name }`. With `{ placeholders: true }` it draws instead and adds one `PLACEHOLDER` warning: an unloaded layout is drawn by the built-in engine, an unloaded math engine leaves the TeX as written, and an unloaded diagram gives an error image.

When a loader fails:

- A rejected diagram or layout loader rejects that `prepare()` or `render()` with a `MermaidError` whose code is `INTERNAL` and whose message is the loader's. The failure is not kept: the next render calls the loader again.
- A rejected `resources.load` rejects the render with `MermaidError('INTERNAL')` and the message `Extension "<id>" failed in resources: …`.
- A loader that resolves to something that is not an engine or a plugin fails the same way, with a message that names the layout or the diagram.

### Discovery in Node: plugin manifests and autoload

A package can describe its plugin in the `mermaid` key of its `package.json`. This is the manifest. Its types are `DiagramManifest`, `ExtensionManifest` and `LayoutManifest` in [`packages/core/src/pipeline/manifest.ts`](../../core/src/pipeline/manifest.ts), and `readManifest` checks one.

```json
{
  "mermaid": { "plugin": "extension", "id": "node-budget", "entry": "./dist/index.js", "export": "nodeBudget" }
}
```

| Key | Diagram | Extension | Layout | Meaning |
| --- | --- | --- | --- | --- |
| `plugin` | `"diagram"` | `"extension"` | `"layout"` | The kind |
| `id` | required | required | optional | The plugin id: a letter, then letters, digits or `-` |
| `entry` | optional | optional | required | Module path of the lazily loaded plugin, relative to the package |
| `export` | optional | optional | optional | The named export that holds the plugin. Default: the module's default export |
| `detector` | optional in the type; needed for autoload | not allowed | not allowed | Module path of the detector, loaded eagerly. The module exports the function as `detector` or as its default export |
| `formats` | optional | not allowed | not allowed | Output formats, default `["svg"]`. `supportsFormat()` reads it without loading the plugin |
| `ascii` | optional | not allowed | not allowed | Module path of the text-output entry. Needs `"ascii"` in `formats` |
| `names` | | | required | The layout names the package provides. `layered` and `dagre` are refused |
| `config` | | | optional | Module path of a small module loaded eagerly. Its `config` export is the config fragment and its `extension` export, if any, is the layout's extension |
| `supports` | | | optional | Graph features the layouts honour, for example `["pin"]` |

A manifest does nothing by itself. `@mermaid-js/plugin-autoload` reads manifests in Node:

```ts
import mermaid from 'mermaid';
import { autoload } from '@mermaid-js/plugin-autoload';

const warnings = await autoload(mermaid);
```

`autoload` finds the app's `package.json`, looks at the packages it lists as dependencies, and registers each one that has a `mermaid` manifest, in package-name order. It never throws because of a package. A package it cannot use gives one `PLUGIN_SKIPPED` warning that names the package. Every manifest path must resolve inside its own package. The `mermaid` command line uses the same code for `--autoload`, and `--plugin <package>` registers one named diagram or extension package (layout packages use `--autoload`).

### The CDN build

The CDN build (`mermaid.min.js` and `mermaid.esm.min.mjs`) has one extra way in, for a page with no bundler: a global queue. A plugin script pushes its plugin onto `globalThis.mermaidPlugins`, before or after Mermaid loads.

```html
<script>
  (globalThis.mermaidPlugins ??= []).push({ package: 'mermaid-node-budget', ...nodeBudget });
</script>
```

Each entry is anything `registerPlugins` accepts, plus an optional `package` field with the plugin's npm package name. Entries are detected and their hooks run in the order the page queued them. The `package` name is used in warnings; for a single plugin, manifest plugin or single `LayoutLoader` entry without `package`, it still registers with the plugin's `id`, `manifest.id` or the loader's `name` standing in. A layout manifest entry with neither `package` nor `manifest.id` is skipped with a `PLUGIN_SKIPPED` warning. A multi-name layout entry uses `{ kind: 'layout', package, names, loader, config?, extension?, supports? }` and requires `package` (omitting `package` skips the entry because `names` provides no fallback name). A bad entry is skipped with a `PLUGIN_SKIPPED` warning on the next render. A draw waits up to five seconds for a registration that is still in progress, then renders without it and adds a `PLUGIN_SKIPPED` warning. See [`packages/mermaid-base/src/plugin-queue.ts`](../../mermaid-base/src/plugin-queue.ts).

The npm build does not read the queue. There you register in code.

## Declaring what a plugin supports

- **Output formats.** A diagram plugin lists them in `formats` (and in its manifest's `formats`). `mermaid.supportsFormat(type, 'ascii')` answers from that list. A render in a format the type does not list throws `UnsupportedFormatError`. The two formats are `svg` and `ascii`.
- **Layout features.** A layout loader lists them in `supports`. Without `'pin'`, a graph with pinned nodes gets a `LAYOUT_PIN_IGNORED` warning.
- **Features an extension handles.** An extension lists them in `claims`. The diagram's parser sees the claims in `DiagramParseContext.claims` and does not warn about a feature that is claimed.
- **Resources an extension can load.** `resources.provides` lists them. `missing()` may only report a resource that `provides` lists. A `name` of `'*'` declares a kind whose names are not known in advance, such as image URLs.

## Config and theme variables

A render's config is resolved once from six layers: the schema defaults, diagram-type defaults, `initialize()`, per-call `{ config }`, front matter, and directives in the diagram text. The result is frozen and passed to every stage.

**A diagram plugin** owns the config section named by its `id` (or `configSection`). Declare the defaults in `configDefaults`. Read the section from `ctx.config`. The type of `ctx.config` knows only core's keys, so narrow it yourself:

```ts
const section = (ctx.config as { hello?: { fontSize?: unknown } }).hello;
```

**An extension or a layout** owns keys through a `ConfigFragment`, defined in [`packages/core/src/config/fragment.ts`](../../core/src/config/fragment.ts):

| Member | Required | What it is for |
| --- | --- | --- |
| `id` | yes | The owner. One fragment for each id; a later registration replaces it |
| `keys` | yes | The plugin's keys as a tree, by top-level key. `0` marks a known leaf and `'open'` an object whose own keys are free. A top-level key that core already has is refused |
| `defaults` | no | Defaults of those keys |
| `aliases` | no | Older keys that map to the plugin's keys: `{ from, to, when?, value? }`. The value moves before the config is checked |
| `secure` | no | Top-level keys that only the integrator may set. Diagram text that sets one gets a `CONFIG_SECURE_KEY` warning and the value is ignored |
| `themeVariables` | no | The plugin's own theme variables, each with a default: a colour, or a rule such as `'mix(primaryColor, white, 20%)'`. A name core already has is refused |

Mermaid knows a fragment's keys only while the plugin is registered. Without the plugin, the same key in a diagram gives a `CONFIG_UNKNOWN_KEY` warning and is ignored. A fragment declares key names, not value types, so check the type of what you read.

In this repository, a package writes `schema/config.fragment.yaml` and `pnpm gen:config` generates `src/generated/config-fragment.ts` from it. Outside it, write the `ConfigFragment` object by hand.

Read theme values through `ctx.theme`. In a diagram's renderer, read every theme value the drawing uses before you open the root `<svg>` element: the root's `style` declares the variables that have been read so far, and a value first read later is not declared there. An extension that needs a theme colour during the draw reads it in `postLayout` for the same reason, as `plugin-hand-drawn` does.

A plugin never tests the theme's name. Every difference between themes is a theme variable.

## Reporting problems

A plugin reports a problem in one of three ways, depending on what kind of problem it is.

| Situation | What to do | What the caller sees |
| --- | --- | --- |
| The diagram text is wrong | The parser adds a diagnostic `{ severity: 'error', code, message, range }` | `render` rejects with a `MermaidError` whose code is `SYNTAX`, `SEMANTIC` or `LIMIT`, with the line, the column and a source snippet in the message |
| Something was ignored or could not be drawn as asked, and the render can go on | Call `ctx.warn({ code, message })` in a diagram, a hook or a layout engine, or `request.warn(…)` in a provider | An entry in `RenderResult.warnings` |
| The plugin has a bug or its input breaks the contract | Throw | `render` rejects with `MermaidError('INTERNAL')`. For an extension the message is `Extension "<id>" failed in <part>: …` |

Give each warning a stable upper-case `code`. Callers match on the code, not on the message. A provider's warnings are given once for each code and message in a render, so warn where you meet the problem.

Decline, do not throw, for input you do not handle: a provider returns `undefined`, and an engine that cannot place a graph can fall back to the built-in `layered` engine and warn.

Do not write to `console`. A caller that renders on a server has no use for it, and the warnings array is the one place integrators look.

## A complete extension plugin

This extension warns when a graph diagram has more nodes than a configured number. It owns one config key, reads the laid-out graph in `postLayout`, and reports through `ctx.warn`.

```ts
// node-budget.ts
import type { ConfigFragment } from '@mermaid-js/core/config';
import type { ExtensionPlugin } from 'mermaid';

const config: ConfigFragment = {
  id: 'node-budget',
  keys: { nodeBudget: { max: 0 } },
  defaults: { nodeBudget: { max: 50 } },
};

export const nodeBudget: ExtensionPlugin = {
  id: 'node-budget',
  config,
  postLayout(laidOut, ctx) {
    if (laidOut.kind !== 'graph') return laidOut;
    const section = (ctx.config as { nodeBudget?: { max?: unknown } }).nodeBudget;
    const max = section?.max;
    const count = laidOut.layout.nodes.size;
    if (typeof max === 'number' && count > max) {
      ctx.warn({
        code: 'NODE_BUDGET_EXCEEDED',
        message: `This ${ctx.diagram} diagram has ${count} nodes; nodeBudget.max is ${max}.`,
      });
    }
    return laidOut;
  },
};
```

Use it:

```ts
import mermaid from 'mermaid';
import { nodeBudget } from './node-budget.js';

await mermaid.registerPlugins([nodeBudget]);

const result = await mermaid.render(
  'd1',
  `---
config:
  nodeBudget:
    max: 1
---
flowchart LR
  A --> B`
);
// result.warnings:
// [{ code: 'NODE_BUDGET_EXCEEDED',
//    message: 'This flowchart diagram has 2 nodes; nodeBudget.max is 1.' }]
```

What the example shows:

- The hook returns `laidOut` unchanged for a diagram that is not a graph. A hook written for graphs passes other kinds through.
- The config value is read as `unknown` and checked, because a fragment declares key names only.
- It has no `postParse` and no `postRender`, so renders keep the streaming writer and, for diagram plugins that opt into `leanParse`, the lean parse. With the extension registered and under its limit, the SVG is byte for byte what it is without the extension.
- It runs for text output too, where `laidOut.units` is `'cell'`.

## A minimal diagram plugin

This diagram type draws one line of text. It shows the required members, a diagnostic for bad input, measurement through the context, and the root element. It is small enough to read in one go, and it leaves out what a real diagram needs: a tokenizer, AST ids on drawn elements, an accessible title, and text output. [new-diagram.md](./new-diagram.md) covers those.

```ts
// hello.ts
import type { DiagramPlugin } from 'mermaid';

interface HelloModel {
  readonly name: string;
}

interface HelloLayout {
  readonly width: number;
  readonly height: number;
  readonly baseline: number;
}

const FONT_SIZE = 16;
const PADDING = 8;

export const hello: DiagramPlugin<HelloModel, HelloLayout> = {
  id: 'hello',
  layoutKind: 'custom',
  detector: (text) => /^\s*hello\b/.test(text),
  parse(text) {
    const match = /^\s*hello[ \t]+(\S.*)$/m.exec(text);
    const range = { start: 0, end: text.length };
    return {
      model: { name: match?.[1]?.trim() ?? '' },
      ast: { id: 'hello', type: 'Hello', range },
      diagnostics: match
        ? []
        : [
            {
              severity: 'error',
              code: 'HELLO_NO_NAME',
              message: 'Write a name after "hello".',
              range,
            },
          ],
      symbols: [],
      statements: [],
    };
  },
  layout(model, ctx) {
    const font = { family: ctx.theme.value('fontFamily'), size: FONT_SIZE, weight: 400 };
    const { ascent, descent } = ctx.measurer.metrics(font);
    return {
      width: ctx.measurer.width(model.name, font, 0) + 2 * PADDING,
      height: ascent + descent + 2 * PADDING,
      baseline: PADDING + ascent,
    };
  },
  render(model, layout, ctx, w) {
    // Read theme values before the root is opened: the root style declares what was read.
    const fill = ctx.theme.color('textColor');
    const family = ctx.theme.font();
    w.open('svg', {
      xmlns: 'http://www.w3.org/2000/svg',
      viewBox: [0, 0, layout.width, layout.height],
      style: ctx.theme.rootStyleText(),
      'font-family': family,
    });
    w.open('text', { x: PADDING, y: layout.baseline, 'font-size': FONT_SIZE, fill });
    w.text(model.name);
    w.close();
    w.close();
  },
};
```

After `await mermaid.registerPlugins([hello])`:

- `mermaid.detectType('hello World')` returns `'hello'`.
- `await mermaid.render('h', 'hello World')` resolves with an SVG that holds `<text …>World</text>`.
- `await mermaid.render('h', 'hello')` rejects with a `MermaidError` whose code is `SYNTAX` and whose message points at line 1, column 1 with the text of the diagnostic.

First-party diagrams open their root with `openSvgRoot` from `@mermaid-js/shared/svg/document`, which also writes the class, the accessible name, the `max-width` style and the style sheet that `theme: 'auto'` needs. See [`packages/shared/src/svg/document.ts`](../../shared/src/svg/document.ts) and the smallest first-party diagram, [`packages/diagram-info`](../../diagram-info).

## Testing a plugin

Test through the public API, in Node, with no DOM shim. Create a fresh API object in each test so that tests do not share a registry.

```ts
import { assertInert } from '@mermaid-js/core/svg';
import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';
import { nodeBudget } from './node-budget.ts';

const FLOW = 'flowchart LR\n  A --> B';
const withMax = (max: number): string => `---\nconfig:\n  nodeBudget:\n    max: ${max}\n---\n${FLOW}`;

async function api() {
  const m = createMermaid();
  m.initialize({ deterministic: true });
  await m.registerPlugins([nodeBudget]);
  return m;
}

describe('node-budget', () => {
  it('warns over the limit', async () => {
    const r = await (await api()).render('d', withMax(1));
    expect(r.warnings.map((w) => w.code)).toEqual(['NODE_BUDGET_EXCEEDED']);
  });

  it('changes nothing under the limit', async () => {
    const plain = createMermaid();
    plain.initialize({ deterministic: true });
    const r = await (await api()).render('d', FLOW);
    expect(r.warnings).toEqual([]);
    expect(r.svg).toBe((await plain.render('d', FLOW)).svg);
  });

  it('keeps the output inert', async () => {
    assertInert((await (await api()).render('d', withMax(1))).svg);
  });
});
```

`initialize({ deterministic: true })` makes Mermaid measure text from its built-in metric tables, so the same input gives the same bytes on every machine. Use it in every test that compares output.

What a plugin's tests should hold:

- **Declining changes nothing.** With the extension registered and not acting, the SVG equals the SVG without it.
- **A fresh API object gives the same bytes.** Render the same text on two new API objects and compare. This is how module state shows up.
- **The output stays on the allow-list.** `assertInert(svg)` throws if the string holds a tag, an attribute or a URL that is not allowed. `@mermaid-js/core/svg/testing` has hostile inputs: `PAYLOADS`, `V12_XSS_CASES`, and `hostileLabelSources()`, which returns them as flowchart sources with the hostile text in a node label and an edge label.
- **Text output still works.** Render with `{ format: 'ascii' }` if your plugin has a `postLayout` or `postParse` hook.
- **Failures name the plugin.** A thrown error surfaces as `MermaidError('INTERNAL')` with your extension's id in the message.
- **`renderSync` works after `preload` or `prepare`,** if your plugin loads anything lazily.

For a layout engine, also check the engine's output with `validateLayout`; see the [layout maker's guide](./layout-makers-guide.md#testing-a-layout).

For code that needs a DOM, split it from the rest. `plugin-html-labels` exports `extensionWith(env)` from [`src/extension.ts`](../../plugin-html-labels/src/extension.ts), where `env` supplies the document, the sanitizer, the measuring and the mounting. Its entry passes the browser's versions and its Node specs pass stand-ins. Behaviour that only a real browser shows is tested with Playwright under [`e2e/dom`](../../../e2e/dom); run those with `pnpm e2e:dom --project=chromium`.

In this repository, run only your package's checks while you work:

```bash
pnpm vitest run packages/plugin-math
pnpm --filter @mermaid-js/plugin-math typecheck
pnpm eslint --quiet packages/plugin-math
```

[testing.md](./testing.md) describes every kind of test in the repository.

## Packaging a plugin outside this repository

- **Depend on the public packages as peers.** List `mermaid` in `peerDependencies` if you import from it, and `@mermaid-js/core` if you import from it, with the version range you tested. A second copy of either package in an app has its own registry and its own types, so do not bundle them into your plugin. The first-party plugins declare `@mermaid-js/core` as their peer.
- **Import only public entry points.** Those are the paths in the `exports` field of [`packages/mermaid/package.json`](../../mermaid/package.json) and [`packages/core/package.json`](../../core/package.json). Never import a file path inside a package, such as `mermaid/dist/registry.js` or `@mermaid-js/core/src/…`. The `mermaid-source` export condition is for this workspace only.
- **Import types with `import type`** where you only need the type. A plugin that uses nothing but types from `mermaid` adds no runtime import.
- **Publish ES modules.** Every first-party package is `"type": "module"`, with `"sideEffects": false` (except `packages/mermaid`, which lists its CDN bundles in `"sideEffects"`).
- **Keep the entry small and load the rest lazily.** A page pays for your entry on every load. Put an engine or a data file behind a `LazyDiagram` loader, a `LayoutLoader` or `resources`.
- **Add a manifest** (the `mermaid` key in `package.json`) so that `autoload` and the command line can find the plugin. Its paths must point inside your package.
- **Export the plugin by name** and also as the default export, as the first-party plugins do, so that both `import { math }` and a manifest without `export` work.
- **Say how to register it.** Installing a plugin does not enable it. Your README needs the one line that does.

For a contribution to this repository, a new `packages/plugin-<name>` or `packages/layout-<name>` package also needs: a row in [`tools/workspace/layout.spec.ts`](../../../tools/workspace/layout.spec.ts) and in the package list of [`tools/release/src/publish.spec.ts`](../../../tools/release/src/publish.spec.ts); for a runtime dependency, the maintainers' agreement, an entry in [`tools/check-deps/check-deps.ts`](../../../tools/check-deps/check-deps.ts) and a `THIRD_PARTY_NOTICES` file; a README; and a changeset (`pnpm changeset`). `pnpm check:deps` fails if `packages/core` imports or names an optional package. Pull requests target the `develop` branch. See [contributing.md](./contributing.md).

Core and the code a page loads for one flowchart each have a size limit that CI enforces, measured as the compressed size of the bundle. A plugin's own code is outside those limits. A change to core that a plugin needs is inside them, so measure before and after and say what you found in the pull request.

## Reference implementations

| Package | What to learn from it |
| --- | --- |
| [`packages/diagram-info`](../../diagram-info) | The smallest complete diagram plugin: parser, custom layout, renderer, text output, manifest |
| [`packages/diagram-pie`](../../diagram-pie) | A small diagram with its own config section and theme variables |
| [`packages/diagram-flowchart`](../../diagram-flowchart) | A graph diagram: how a `LayoutGraph` is built and how `ctx.layout` is called |
| [`packages/plugin-math`](../../plugin-math) | An inline provider for a delimiter pair, and a heavy engine loaded as a resource only for diagrams that use it |
| [`packages/plugin-icons`](../../plugin-icons) | A pattern provider, glyphs, a `postRender` hook, and per-render notes kept in the shared scratch object |
| [`packages/plugin-hand-drawn`](../../plugin-hand-drawn) | An outline drawer, a config fragment with aliases for older keys, and a theme value read in `postLayout` |
| [`packages/plugin-interactions`](../../plugin-interactions) | `postParse` handing data to `afterMount` through `ctx.state`, claims, and an integrator-only config key |
| [`packages/plugin-html-labels`](../../plugin-html-labels) | A whole-label provider, DOM code split from logic for testing, and content made safe again in `afterMount` |
| [`packages/plugin-autoload`](../../plugin-autoload) | How manifests are read and confined to their package, and how failures become warnings |
| [`packages/layout-elk`](../../layout-elk) | A layout package: several names for one engine, a config fragment, a layout extension, a manifest with an eager `config` module |
| [`packages/layout-tala`](../../layout-tala) | A layout that declares `supports: ['pin']` and falls back to `layered` with a warning when it cannot lay a diagram out. It is a private workspace package and is not published to npm |

## Limits of the contract

These are things a plugin cannot do with the contract as it is. Each is a fact about the code.

**All plugins**

- Nothing in a draw can be asynchronous. A layout engine, a hook or a provider that needs a worker or a network call has to load its data as a resource during `prepare`.
- There are two output formats, `svg` and `ascii`. A plugin cannot add a third.
- Diagram text cannot register or enable a plugin.
- A plugin cannot supply the text measurer. The measurer is an integrator option (`initialize({ measurer })`), and there is one for a render.

**Diagram plugins**

- A third-party diagram cannot take a first-party id or type name unless the integrator registers it with `{ replace: true }`.
- `layoutParts` (a part of a drawing that loads with one layout) works only for Mermaid's own packages. Entries from other packages are ignored.
- The built-in `tree` engine is reached only by a diagram that names it as its `layoutEngine.default`.

**Layout engines**

- Text output never uses a registered engine. It always lays out with the built-in `layered` engine and adds one `ASCII_DROPPED` warning when the config names another layout.
- A layout loader's `extension` cannot have `claims`, `inline`, `glyphs` or `resources`. Register a separate extension for those.
- `supports` has one value, `'pin'`.
- Only the built-in `layered` engine reads edge ports (`LayoutEdge.ports`). With any other engine, a graph that has them gets a `LAYOUT_PORT_IGNORED` warning.
- A manifest cannot use the layout names `layered` or `dagre`, and discovery skips a package that names another built-in core layout (`tree`, `compass`, `swimlane`).

**Extension plugins**

- A config fragment cannot add keys under a config key that core owns. A plugin cannot add `flowchart.myOption`; it needs a top-level key of its own.
- A fragment's theme variable cannot reuse the name of one of core's.
- `postParse` cannot change what is drawn. Its return value goes to other extensions' hooks only.
- There is no hook when a render ends and none when a mounted diagram is removed. An extension that adds DOM nodes has to clean them up itself.
- A `postRender` hook switches every render to the tree writer and a second allow-list check, whether or not the hook changes anything for that diagram.
- A `postParse` hook switches diagram plugins with `leanParse: true` to the full parse on every render.
- Only the first registered extension with an `outline` drawer is asked. Two outline extensions do not combine.
- A whole-label provider that takes a label hides it from inline providers, and it cannot ask another extension to draw a span inside its label. A provider that cannot draw math or icons has to decline labels that contain them, as `plugin-html-labels` does.
- Inline and glyph providers do not get the hook context. They cannot read the config or `ctx.state`. They get the label's font, the measurer, the icon packs, a warning function and one scratch object that all extensions share for the render; key what you put there by your extension id. Label providers and outline drawers do get the hook context.
- A label can hold at most 32 inline boxes. Beyond that, the spans are shown as written with an `INLINE_LIMIT` warning.
- The allow-list has a fixed set of `data-` attributes: `data-id`, `data-ast`, `data-mermaid-version`, `data-p`, `data-color-id` and `data-venn-sets`. A plugin cannot add its own `data-` attribute to the SVG string. To mark elements, use a `class`.
- The SVG string can hold no HTML. A plugin that needs HTML puts it into the mounted DOM in `afterMount` and is responsible for sanitizing it.
- Not every diagram type hands its text to label layout, so `label` and `inline` providers do not see all text. Gitgraph, info, JSON, YAML and treeView diagrams draw their text themselves and ask no provider. Several other types draw some of their text themselves.

**If you know v12:** `registerExternalDiagrams` and `registerLayoutLoaders` keep their names and v12 meanings (`registerPlugins` takes diagrams, extensions and layouts in one call), and a v12-style `{ id, detector, loader }` entry still registers. What a loader returns is different: a `DiagramPlugin` object with `parse`, `layout` and `render` as pure functions, not a `db`, a `renderer` and a `styles` function. A layout is a function from a measured graph to positions, and no longer receives an SVG element.
