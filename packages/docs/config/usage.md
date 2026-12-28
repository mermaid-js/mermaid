---
title: Install & JS API
description: 'Install Mermaid from npm or CDN, render in browsers, React/Vue SPAs, Node.js, workers, or synchronous Markdown pipelines, and configure security.'
outline: 'deep'
---

# Install & JS API

## Install Mermaid v13 {#install}

<PluginPicker />

### CDN (No Build Step)

The ES module build loads each diagram type on demand and renders `.mermaid` elements on page load:

```html
<pre class="mermaid">
  flowchart LR
    A[Text] --> B[SVG]
</pre>
<script type="module">
  import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@13/dist/mermaid.esm.min.mjs';
</script>
```

Or the classic single-file script, for pages that cannot load ES modules:

```html
<script src="https://cdn.jsdelivr.net/npm/mermaid@13/dist/mermaid.min.js"></script>
```

`mermaid` keeps v12's CDN file names: `dist/mermaid.esm.min.mjs` loads diagram chunks lazily, while `dist/mermaid.min.js` is an all-in-one classic (IIFE) bundle with no lazy loading. Both render on page load; call `mermaid.initialize({ startOnLoad: false })` to turn that off.

When self-hosting, copy the whole `dist/` folder and load `mermaid.esm.min.mjs` from it, so the entry and `chunks/` stay together. Chunks always load from the folder the entry was loaded from.

For batteries-included plugins and layouts, use `@mermaid-js/mermaid-max` (`dist/mermaid-max.esm.min.mjs`); for minimal installs, use `@mermaid-js/mermaid-base` (see **[Packages & Bundles](./packages.md)**).

---

## Browser Rendering

### 1. Page Sweep (`mermaid.run`)

`mermaid.run()` renders every unprocessed `.mermaid` element. The CDN builds call it on page load unless `startOnLoad: false`. Imported from npm, nothing renders until you call `run()` (or `initialize({ startOnLoad: true })`):

```js
import mermaid from 'mermaid';

await mermaid.run({ querySelector: '.mermaid' });
```

| `run()` option | Purpose |
| :--- | :--- |
| `querySelector` | Elements to render. Default `'.mermaid'`. |
| `nodes` | The elements to render; `querySelector` is ignored when set. |
| `postRenderCallback` | Called after each diagram is rendered, with its id. |
| `suppressErrors` | Resolve instead of rejecting when a diagram fails. Default `false`. |

### 2. Reactive Components (`mermaid.mount`)

For React, Vue, Svelte, or live editors — serializes `update(code)` calls, re-renders after CSS web fonts load, runs `bindFunctions`, and tracks container width (`availableWidth: true`):

```tsx
import { useEffect, useRef } from 'react';
import mermaid, { type Mounted } from 'mermaid';

mermaid.initialize({ startOnLoad: false });

export function MermaidDiagram({ code }: { code: string }) {
  const elRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef<Mounted | null>(null);

  useEffect(() => {
    if (!elRef.current) return;
    mountedRef.current = mermaid.mount(elRef.current, code, { availableWidth: true });
    return () => mountedRef.current?.destroy();
  }, []);

  useEffect(() => {
    void mountedRef.current?.update(code);
  }, [code]);

  return <div ref={elRef} />;
}
```

### 3. Raw SVG (`mermaid.render`)

Always call `bindFunctions?.(el)` after inserting `svg` into the DOM so interaction and HTML-label plugins activate:

```js
import mermaid, { MermaidError, renderErrorSvg } from 'mermaid';

mermaid.initialize({ startOnLoad: false });

const el = document.querySelector('#diagram');
try {
  const { svg, bindFunctions } = await mermaid.render('flow', 'flowchart LR\n  A --> B');
  el.innerHTML = svg;
  bindFunctions?.(el);
} catch (err) {
  if (err instanceof MermaidError) el.innerHTML = renderErrorSvg(err);
}
```

---

## Server, Workers & Synchronous Pipelines

Use `createMermaid()` for isolated per-request state and `deterministic: true` for byte-identical SVG output across machines:

```js
import { createMermaid } from 'mermaid';

const m = createMermaid();
m.initialize({ deterministic: true });

const { svg, width, height, warnings } = await m.render('arch', 'flowchart TD\n  API --> DB');
```

::: tip Server SVG-to-PNG/PDF rasterizers (`sharp`, `resvg`, Inkscape)
Pass `output: { cssVariables: false }` to `initialize()` when rasterizing outside a browser so colors emit as static hex/RGB instead of CSS Color 5 expressions.
:::

### Running in an Web Worker

See [Web Workers & Timeouts](./web-worker.md) on how to render within a web worker,
with a timeout to limit slow diagram and potential DoS (denial-of-service) attacks.

### Synchronous Hosts (`preload`, `prepare` & `renderSync`)

| Method | When to use |
| :--- | :--- |
| **`await mermaid.render(id, text)`** | Default choice for browsers, Node, and async pipelines — loads any needed diagram/layout chunk automatically. |
| **`await mermaid.prepare(text)` + `mermaid.renderSync(text)`** | Loads everything one specific `text` needs (diagram, layout, theme, plugins), so the `renderSync(text)` that follows never throws `NotLoadedError`. Use it whenever you can run an async step per diagram. |
| **`await mermaid.preload(request)` + `mermaid.renderSync(text)`** | Fully synchronous hosts (`markdown-it`, React `renderToString`) that load a fixed set of resources once at startup. `renderSync` throws `NotLoadedError` for anything outside that set. |

`preload()` loads only what you name. Diagram text can ask for more than a diagram type: a theme in its frontmatter, a layout, a math label or text output each need their own chunk.

| `preload()` key | Loads |
| :--- | :--- |
| `types` | Diagram types or plugin ids (`'flowchart'`, `'sequence'`, …). |
| `themes` | Themes a diagram may name (`'forest'`, `'classic'`, `'dark'`, …). The default theme needs no entry. |
| `layouts` | Layout engines a diagram may name (`'elk'`, `'tidy-tree'`, `'swimlane'`, …). |
| `formats` | `['ascii']` also loads each listed type's text renderer. |
| `iconPacks` | Runs the loaders of these registered icon packs. |
| `math` | `true` loads what a registered math plugin provides, for `$$…$$` labels. |
| `extensions` | Lazily registered extension plugins, by id. |
| `embeds` | `true` gets `renderSync` ready for [embedded diagrams](../syntax/embedded-diagrams.md) (`mermaid id { … }`). It loads only the shared code that draws them, not any diagram type: list the outer diagram's type and each embedded type in `types`. |

In `markdown-it`, save the original fence rule and pass it all five arguments when falling back. This preserves the formatting of ordinary code blocks and diagrams that need resources you did not preload.

```js
import MarkdownIt from 'markdown-it';
import { createMermaid, NotLoadedError } from 'mermaid';

const m = createMermaid();
m.initialize({ deterministic: true });
await m.preload({
  types: ['flowchart', 'sequence', 'er'],
  themes: ['dark', 'forest', 'neutral'],
});

const md = new MarkdownIt();
const defaultFence = md.renderer.rules.fence;
md.renderer.rules.fence = (...args) => {
  const [tokens, idx] = args;
  const token = tokens[idx];
  if (token.info.trim() !== 'mermaid') return defaultFence(...args);
  try {
    return m.renderSync(token.content).svg;
  } catch (err) {
    // A diagram type, theme or layout that was not preloaded.
    if (err instanceof NotLoadedError) return defaultFence(...args);
    throw err;
  }
};
```

Pass `{ placeholders: true }` to `renderSync()` to draw a stand-in for a missing resource, with a `PLACEHOLDER` warning, instead of throwing.

---

## Plain-Text (`ascii`) Output

Every built-in diagram supports text output. Unicode box drawing is the default. Set `ascii.charset` to `'ascii'` for ASCII glyphs, or pass `styled: true` alongside `format` to receive semantic runs in `styledRows` with either charset.

```js
const { text, columns, rows } = await mermaid.render('txt', 'flowchart LR\n  A --> B', {
  format: 'ascii',
  ascii: { charset: 'unicode', maxWidth: 80 }, // or charset: 'ascii'
});
```

---

## Validation, Errors & Security

```js
const result = await mermaid.parse(code, { suppressErrors: true }); // ParseResult | false
```

Failed `parse()` / `render()` calls throw `MermaidError { code, message, shortMessage, line, column, diagnostics }` (`'SYNTAX'`, `'SEMANTIC'`, `'LIMIT'`, `'UNSUPPORTED_DIAGRAM'`, `'UNSUPPORTED_FORMAT'`, `'NOT_LOADED'`, `'INTERNAL'`). `error.message` is the multi-line formatted code frame (suitable for logs, terminals, or `<pre>` blocks); use `error.shortMessage` for a uniform single-line summary (`error.diagnostics[0].message` when diagnostics exist, or the first line of `error.message` otherwise). `NotLoadedError` and `UnsupportedFormatError` are exported subclasses for the `'NOT_LOADED'` and `'UNSUPPORTED_FORMAT'` cases. Non-fatal diagnostics return in `result.warnings`, each a `{ code, message, range?, related? }` object whose optional UTF-16 `range` and `related` spans match `@mermaid-js/language-service` whenever preprocessing or parsing produced them.

| `securityLevel` | Behavior |
| :--- | :--- |
| `'strict'` *(default)* | Inert SVG; allows `http:`, `https:`, `mailto:`, and relative links; blocks JS click callbacks. |
| `'stricter'` | Relative links only (`/docs`, `#id`); blocks external URLs. |
| `'loose'` | Enables JS click callbacks and sequence menus when `@mermaid-js/plugin-interactions` is registered. |

---

## API Reference

| Export | Signature | Purpose |
| :--- | :--- | :--- |
| `initialize` | `(config?: InitializeConfig) => void` | Set site-wide configuration snapshot. |
| `render` | `(id: string, text: string, opts?) => Promise<RenderResult \| TextRenderResult>` | Render diagram to SVG or `{ format: 'ascii' }` text. |
| `mount` | `(el: HTMLElement, text: string, opts?) => Mounted` | Mount & manage a live browser container (`update`, `destroy`, `ready`). |
| `run` | `(opts?: RunOptions) => Promise<void>` | Render matching DOM elements (`.mermaid` by default). |
| `parse` | `(text: string, opts?: ParseOptions) => Promise<ParseResult \| false>` | Validate syntax and extract metadata (`diagramType`, `config`, `warnings`). |
| `preload` | `(req: PreloadRequest) => Promise<void>` | Load the named diagram types, themes, layouts and formats so `renderSync()` can use them. |
| `prepare` | `(text: string, opts?) => Promise<Prepared>` | Load everything one diagram needs. Resolves to `{ diagramType, config, parse, warnings }`: the resolved config and parse result, without drawing. |
| `renderSync` | `(text: string, opts?) => RenderResult \| TextRenderResult` | Render synchronously from what is already loaded; throws `NotLoadedError` otherwise. |
| `createMermaid` | `() => Mermaid` | Create an isolated `mermaid` instance. |
| `registerPlugins` | `(plugins, opts?) => Promise<void>` | Register diagrams, `@mermaid-js/plugin-*` extensions, and layout loaders (`elkLayouts`, `gridLayouts`, `tidyTreeLayouts`) in one call. |
| `registerExternalDiagrams` | `(diagrams, opts?) => Promise<void>` | Register external diagrams only (throws `TypeError` for extensions or layouts; use `registerPlugins` instead). |
| `registerLayoutLoaders` | `(loaders: LayoutLoader[]) => void` | Register layout engines synchronously (`elkLayouts`, `gridLayouts`, `tidyTreeLayouts`). |
| `registerIconPacks` | `(packs: IconLoader[]) => void` | Supply Iconify JSON collections (requires `@mermaid-js/plugin-icons`). |
| `detectType` / `supportsFormat` | `(text: string, config?) => string` / `(type, format) => boolean` | Detect the diagram type, as its v12 name (`'flowchart-v2'`, `'classDiagram'`), or check `'svg'` / `'ascii'` support. |
| `renderErrorSvg` | `(error: MermaidError) => string` | Render a `MermaidError` as an inert diagnostic SVG card. |
