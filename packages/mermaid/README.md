# mermaid

Mermaid v13 renders diagrams from text without a browser DOM: in Node, Deno, web workers, and browsers. Its output is deterministic, and it has zero third-party runtime dependencies.

[Documentation](https://mermaid.js.org/) · [Live Editor](https://mermaid.live/) · [GitHub](https://github.com/mermaid-js/mermaid) · [Migration Guide (v12 → v13)](https://github.com/mermaid-js/mermaid/blob/develop/v13/docs/MIGRATION.md)

## Install & Usage

```bash
npm install mermaid
```

```js
import mermaid from 'mermaid';

const { svg } = await mermaid.render('id', 'flowchart LR\n  A --> B');
const { text } = await mermaid.render('id', 'flowchart LR\n  A --> B', { format: 'ascii' });
```

All 34 first-party diagram types are included. Bundlers split each type into its own chunk, so a page downloads only the types it renders.

The bundle size budget is tracked in [`size-budget.json`](https://github.com/mermaid-js/mermaid/blob/develop/packages/mermaid/size-budget.json), with separate gzipped limits for core (everything loaded before any diagram chunk) and core plus flowchart.

## Browser / CDN

Load the lazy ES module build directly in a browser (each diagram type downloads on first use; `startOnLoad` defaults to `true` on CDN):

```html
<pre class="mermaid">
  flowchart LR
    A --> B
</pre>
<script type="module">
  import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@13/dist/mermaid.esm.min.mjs';
</script>
```

For environments that require a classic script tag, a self-contained single-file IIFE build is also published at `https://cdn.jsdelivr.net/npm/mermaid@13/dist/mermaid.min.js`.

## All-in-one with plugins & layouts (`@mermaid-js/mermaid-max`)

If you want all built-in browser plugins and layout engines pre-registered out of the box, install [`@mermaid-js/mermaid-max`](https://www.npmjs.com/package/@mermaid-js/mermaid-max):

```bash
npm install @mermaid-js/mermaid-max
```

```js
import mermaid from '@mermaid-js/mermaid-max';

const { svg } = await mermaid.render('id', 'flowchart LR\n  A[$$E=mc^2$$] --> B');
```

`@mermaid-js/mermaid-max` pre-registers `@mermaid-js/plugin-hand-drawn`, `@mermaid-js/plugin-html-labels` (off by default; enable with `initialize({ htmlLabels: true })`), `@mermaid-js/plugin-icons`, `@mermaid-js/plugin-interactions`, `@mermaid-js/plugin-math`, `@mermaid-js/layout-elk`, `@mermaid-js/layout-tidy-tree`, and `@mermaid-js/layout-grid` as lazy loaders so each loads only on first use.

## Pick your diagrams (`@mermaid-js/mermaid-base` / `mermaid/slim`)

`@mermaid-js/mermaid-base` (and `mermaid/slim` if you already depend on `mermaid`) exposes the exact same public API without bundling the first-party diagrams. Only the diagrams you register with `registerPlugins()` are bundled:

```bash
npm install @mermaid-js/mermaid-base @mermaid-js/diagram-flowchart
```

```js
import mermaid from '@mermaid-js/mermaid-base';
import { flowchart } from '@mermaid-js/diagram-flowchart';
// Optional: include for text output (`format: 'ascii'`):
import { ascii } from '@mermaid-js/diagram-flowchart/ascii';

await mermaid.registerPlugins([{ ...flowchart, ascii }]);
const { svg } = await mermaid.render('id', 'flowchart LR\n  A --> B');
```

To load each diagram on first use, pass lazy `{ id, loader }` entries (with an optional lazy `ascii` loader for text output). By default (`lazyLoad: true`), a loader runs when a diagram of that type is first rendered rather than during `registerPlugins()`, and a bundler puts each in a chunk of its own (pass `{ lazyLoad: false }` to load immediately during registration). Eager plugin objects and lazy loaders mix in one call:

```js
import mermaid from '@mermaid-js/mermaid-base';
import { pie } from '@mermaid-js/diagram-pie';

await mermaid.registerPlugins([
  { id: 'flowchart', loader: () => import('@mermaid-js/diagram-flowchart') },
  {
    id: 'sequence',
    loader: () => import('@mermaid-js/diagram-sequence'),
    ascii: () => import('@mermaid-js/diagram-sequence/ascii'),
  },
  pie,
]);
```

A loader that fails, or that resolves to a module without that diagram's plugin, rejects the render with an error naming the id (a failed load is tried again on the next render). Before the first load, `supportsFormat` answers from the diagram's manifest.

A diagram type that you did not register is still detected, and rendering it rejects with an `UNSUPPORTED_DIAGRAM` error. `startOnLoad` defaults to `false` on npm: call `mermaid.render()`, `mermaid.run()`, or `mermaid.initialize({ startOnLoad: true })`.

## Command line

```bash
npx mermaid render diagram.mmd --format ascii
```

## Feedback

[Open an issue](https://github.com/mermaid-js/mermaid/issues/new/choose) with the exact version (`npm ls mermaid`) and the diagram source.
