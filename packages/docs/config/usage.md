---
title: Install & JS API
description: 'Install Mermaid from npm or CDN, render in browsers, React/Vue SPAs, Node.js, workers, or synchronous Markdown pipelines, and configure security.'
outline: 'deep'
---

# Install & JS API

## Install Mermaid v13 {#install}

<PluginPicker />

### CDN (No Build Step)

```html
<pre class="mermaid">
  flowchart LR
    A[Text] --> B[SVG]
</pre>
<script src="https://cdn.jsdelivr.net/npm/mermaid@13/dist/mermaid.min.js"></script>
```

Or via ESM `<script type="module">`:

```html
<script type="module">
  import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@13/dist/mermaid.esm.min.mjs';
  mermaid.initialize({ startOnLoad: true });
</script>
```

`mermaid` keeps v12's CDN entry points: `dist/mermaid.min.js` is an all-in-one IIFE bundle (no lazy loading, `startOnLoad` enabled), while `dist/mermaid.esm.min.mjs` loads diagram chunks lazily on demand. When self-hosting `dist/`, keep `mermaid.esm.min.mjs` and `chunks/` together (or set `data-cdn-base="https://cdn.example.com/mermaid/dist/"` on the `<script>` tag). For batteries-included plugins and layouts, use `@mermaid-js/mermaid-max` (`dist/mermaid-max.esm.min.mjs`); for minimal installs, use `@mermaid-js/mermaid-base` (see **[Packages & Bundles](./packages.md)**).

---

## Browser Rendering

### 1. Page Sweep (`mermaid.run`)

Renders `.mermaid` elements automatically on load unless `startOnLoad: false`:

```js
import mermaid from 'mermaid';

mermaid.initialize({ startOnLoad: false });
await mermaid.run({ querySelector: '.mermaid' });
```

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

### Synchronous Hosts (`preload`, `prepare` & `renderSync`)

| Method | When to use |
| :--- | :--- |
| **`await mermaid.render(id, text)`** | Default choice for browsers, Node, and async pipelines — loads any needed diagram/layout chunk automatically. |
| **`await mermaid.preload({ types })` + `mermaid.renderSync(text)`** | Synchronous hosts (`markdown-it`, React `renderToString`) where you preload the diagram types you support once at startup. |
| **`await mermaid.prepare(text)` + `mermaid.renderSync(text)`** | Loads only the chunks required for one specific `text` (diagram, layout, plugins) so a subsequent `renderSync(text)` never throws `NotLoadedError`. |

```js
import { createMermaid } from 'mermaid';

const m = createMermaid();
m.initialize({ deterministic: true });
await m.preload({ types: ['flowchart', 'sequence', 'er'] });

md.renderer.rules.fence = (tokens, idx) => {
  if (tokens[idx].info.trim() === 'mermaid') {
    return m.renderSync(tokens[idx].content).svg;
  }
  return defaultFence(tokens, idx);
};
```

---

## Plain-Text (`ascii`) Output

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

Failed `parse()` / `render()` calls throw `MermaidError { code, message, line, column }` (`'SYNTAX'`, `'SEMANTIC'`, `'LIMIT'`, `'UNSUPPORTED_DIAGRAM'`, `'UNSUPPORTED_FORMAT'`, `'NOT_LOADED'`, `'INTERNAL'`). Non-fatal diagnostics return in `result.warnings`.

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
| `preload` / `prepare` / `renderSync` | `(req) => Promise<void>` / `(text, opts?) => Promise<void>` / `(text, opts?) => RenderResult \| TextRenderResult` | Preload chunks by type (`preload`) or for a single diagram (`prepare`) so `renderSync()` runs synchronously. |
| `createMermaid` | `() => Mermaid` | Create an isolated `mermaid` instance. |
| `registerPlugins` | `(plugins, opts?) => Promise<void>` | Register diagrams, `@mermaid-js/plugin-*` extensions, and layout loaders (`elkLayouts`, `tidyTreeLayouts`) in one call. |
| `registerExternalDiagrams` | `(diagrams, opts?) => Promise<void>` | Register external diagrams only (throws `TypeError` for extensions or layouts; use `registerPlugins` instead). |
| `registerLayoutLoaders` | `(loaders: LayoutLoader[]) => void` | Register layout engines synchronously (`elkLayouts`, `tidyTreeLayouts`). |
| `registerIconPacks` | `(packs: IconLoader[]) => void` | Supply Iconify JSON collections (requires `@mermaid-js/plugin-icons`). |
| `detectType` / `supportsFormat` | `(text: string, config?) => string` / `(type, format) => boolean` | Detect the diagram type id or check `'svg'` / `'ascii'` support. |
| `renderErrorSvg` | `(error: MermaidError) => string` | Render a `MermaidError` as an inert diagnostic SVG card. |
