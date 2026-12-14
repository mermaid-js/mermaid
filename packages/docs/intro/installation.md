---
description: 'Install Mermaid v13 from npm or a CDN: choose between mermaid, @mermaid-js/mermaid-base, and @mermaid-js/mermaid-max, render async or sync, and compose custom bundles.'
outline: 'deep'
---

# Installation & Packages

Install Mermaid with your preferred package manager:

```bash
npm install mermaid
```

```bash
# Yarn
yarn add mermaid

# pnpm
pnpm add mermaid
```

```note
While Mermaid v13 is in beta (`mermaid@latest` still points to v12), install the beta tag explicitly: `npm install mermaid@v13-beta` (or `@mermaid-js/mermaid-base@v13-beta` / `@mermaid-js/mermaid-max@v13-beta`).
```

Mermaid v13 renders without a browser DOM (Node.js 20+, Deno, web workers, and modern browsers) and splits diagram types and optional features into packages so bundlers only load what each page uses.

## Which package?

Mermaid ships three installable distribution tiers. Each tier builds on the one above it:

| Package                    | What it includes                                                                                                                                                                                                  | When to use it                                                                                                       |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `@mermaid-js/mermaid-base` | Public API (`createMermaid`, `render`, `prepare`, `renderSync`, `preload`, `parse`, `run`, `mount`), registry, first-party detectors, and DOM adapter. No diagram packages bundled and no default instance.       | You want the smallest install and bundle, passing only the `@mermaid-js/diagram-*` packages you need.                |
| `mermaid` _(recommended)_  | `@mermaid-js/mermaid-base` plus all 34 first-party diagram types and built-in layout engines (`layered`, `tree`, `compass`, `swimlane`), with zero third-party runtime dependencies.                              | Default choice for most websites, apps, and server-side renderers. Add optional plugins only when you need them.     |
| `@mermaid-js/mermaid-max`  | Everything in `mermaid` plus all 8 first-party browser plugins and optional layouts (`hand-drawn`, `html-labels`, `icons`, `interactions`, `math`, `elk`, `tidy-tree`, `grid`), each registered as a lazy loader. | You are upgrading from v12 and want full feature parity in one import, or you host arbitrary user-authored diagrams. |

### Key defaults to know

- **`startOnLoad` is off by default on npm, on by default on CDN.** Importing `mermaid` or `@mermaid-js/mermaid-max` from npm registers no `load` listener and renders nothing until you call `render()`, `run()`, or `initialize({ startOnLoad: true })`. The CDN builds keep `startOnLoad: true` so `<pre class="mermaid">` blocks still render on page load.
- **Lazy startup in `@mermaid-js/mermaid-max`.** Plain diagrams rendered through `@mermaid-js/mermaid-max` load none of the eight plugin or layout bodies and produce the exact same SVG as `mermaid`.
- **HTML labels in `@mermaid-js/mermaid-max`.** `@mermaid-js/plugin-html-labels` is pre-registered but **off by default** so labels draw as safe SVG text. Call `mermaid.initialize({ htmlLabels: true })` to enable HTML labels; diagram text cannot turn them on.
- **Independent default instances.** Importing `@mermaid-js/mermaid-max` creates its own default instance and never modifies `mermaid`'s default instance.

## Three ways to render

Mermaid v13 separates loading resources (diagram modules, layout engines, themes, icon packs, math) from drawing SVG. Choose the mode that fits your integration:

### 1. Async `render()`

The simplest API. `render()` detects the diagram type, loads any required chunks or plugins, lays out the diagram, and returns `{ svg, width, height, warnings }`.

```js
import mermaid from 'mermaid';

const { svg } = await mermaid.render('diagram-1', 'flowchart LR\n  A[Start] --> B[End]');
```

### 2. `prepare()` then `renderSync()`

Parse and load everything a specific diagram needs asynchronously, then draw synchronously without parsing a second time. Useful in UI frameworks, live editors, or when re-rendering at different widths (`availableWidth`).

```js
import mermaid from 'mermaid';

const text = 'flowchart LR\n  A[Start] --> B[End]';
await mermaid.prepare(text);

// Synchronous and pure — reuses the cached parse from prepare()
const { svg } = mermaid.renderSync(text, { id: 'diagram-1' });
```

### 3. `preload()` then `renderSync()`

Load known diagram types, layouts, themes, output formats, icon packs, math, or lazy extensions once up front, then render any matching diagram synchronously on demand.

```js
import mermaid from 'mermaid';

await mermaid.preload({ types: ['flowchart', 'sequence'] });

const { svg } = mermaid.renderSync('flowchart LR\n  A[Start] --> B[End]', {
  id: 'diagram-1',
});
```

## Compose-from-base recipe

If your app only renders a few diagram types and you want a minimal `node_modules` install and bundle, install `@mermaid-js/mermaid-base` alongside only the `@mermaid-js/diagram-*` packages you use:

```bash
npm install @mermaid-js/mermaid-base @mermaid-js/diagram-flowchart @mermaid-js/diagram-sequence
```

Pass diagrams to `createMermaid({ diagrams })` as eager plugin objects, lazy loader functions, or a mix of both:

```js
import { createMermaid } from '@mermaid-js/mermaid-base';
import { flowchart } from '@mermaid-js/diagram-flowchart';

const mermaid = createMermaid({
  diagrams: {
    // Eager plugin object: bundled with your entry point
    flowchart,
    // Lazy loader: split into its own chunk and loaded on first sequence diagram
    sequence: () => import('@mermaid-js/diagram-sequence'),
  },
});

const { svg } = await mermaid.render('diagram-1', 'flowchart LR\n  A --> B');
const { svg: seqSvg } = await mermaid.render('diagram-2', 'sequenceDiagram\n  Alice->>Bob: Hi');
```

Every first-party diagram type is still detected in v12 order; rendering a type that was not passed to `createMermaid` rejects with `MermaidError` (`code: 'UNSUPPORTED_DIAGRAM'`). You can also register optional layout engines or plugins on your instance with `mermaid.registerLayoutLoaders(...)` and `mermaid.registerExternalDiagrams(...)`.

```note
If you already depend on `mermaid`, the `mermaid/slim` subpath re-exports `@mermaid-js/mermaid-base` with the same `createMermaid({ diagrams })` API.
```

## Using `@mermaid-js/mermaid-max`

For full v12 feature parity (hand-drawn look, HTML labels, icons, click callbacks, `$$…$$` TeX math, and the `elk`, `tidy-tree`, and `grid` layouts) without registering each package manually:

```bash
npm install @mermaid-js/mermaid-max
```

```js
import mermaid from '@mermaid-js/mermaid-max';

// Math, handDrawn, elk, tidy-tree and grid work with no manual registration
const { svg } = await mermaid.render('diagram-1', 'flowchart LR\n  A[$$E=mc^2$$] --> B');

// HTML labels are installed and off by default; opt in explicitly if needed
mermaid.initialize({ htmlLabels: true });
```

## Using Mermaid from a CDN

CDN builds keep `startOnLoad: true` by default, so `<pre class="mermaid">` elements render automatically when the page loads.

### Recommended: lazy ES module (`mermaid.esm.min.mjs`)

Loads only the core entry up front and fetches each diagram chunk on first use:

```html
<pre class="mermaid">
  flowchart LR
    A[Client] --> B[Load Balancer]
</pre>
<script type="module">
  import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@13/dist/mermaid.esm.min.mjs';
</script>
```

### Full feature parity on CDN (`@mermaid-js/mermaid-max`)

If your diagrams use math, icons, hand-drawn look, HTML labels, click callbacks, or `elk` / `tidy-tree` / `grid` layouts, load `@mermaid-js/mermaid-max`'s self-contained lazy ES module build:

```html
<script type="module">
  import mermaid from 'https://cdn.jsdelivr.net/npm/@mermaid-js/mermaid-max@13/dist/mermaid-max.esm.min.mjs';
  // Optional: opt in to HTML labels
  mermaid.initialize({ htmlLabels: true });
</script>
```

### Legacy classic `<script>` tag (`mermaid.min.js`)

For backwards compatibility with existing `<script>` tags, `file://` pages, and hosts that cannot load ES modules, `mermaid` also ships self-contained single-file classic IIFE bundles (`dist/mermaid.min.js` and `dist/mermaid.js`) containing all 34 first-party diagram types and no extension plugins. New pages should use the lazy ES module entry (`mermaid.esm.min.mjs`) above.

```html
<script src="https://cdn.jsdelivr.net/npm/mermaid@13/dist/mermaid.min.js"></script>
```
