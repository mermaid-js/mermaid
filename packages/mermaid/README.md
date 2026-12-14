# mermaid

> [!NOTE]
> `mermaid@latest` is v12. Mermaid v13 is published under the npm tag `v13-beta`, which the commands below use.

Mermaid v13 renders without a browser DOM: in Node, Deno, web workers and browsers. Its output is deterministic, and it has no third-party runtime dependencies.

## Everything

```bash
npm install mermaid@v13-beta --save-exact
```

```js
import mermaid from 'mermaid';

const { svg } = await mermaid.render('id', 'flowchart LR\n  A --> B');
const { text } = await mermaid.render('id', 'flowchart LR\n  A --> B', { format: 'ascii' });
```

Every first-party diagram type is included. Bundlers split each type into its own chunk, so a page downloads only the types it renders.

The size budget is in [`size-budget.json`](./size-budget.json). It has two limits, both gzipped: one for core, which is everything the `mermaid` entry loads before any diagram chunk, and one for core plus flowchart, as loaded for one flowchart render.

## Pick your diagrams

`mermaid/slim` (and the standalone `@mermaid-js/mermaid-base` package) exposes the exact same public API without bundling the first-party diagrams. Only the diagrams you register with `registerPlugins()` are bundled. Each package has its own version. The newest `mermaid@v13-beta` depends on the newest `@v13-beta` of each diagram package, so install them together:

```bash
npm install @mermaid-js/mermaid-base@v13-beta @mermaid-js/diagram-flowchart@v13-beta --save-exact
```

```js
import mermaid from '@mermaid-js/mermaid-base';
import { flowchart } from '@mermaid-js/diagram-flowchart';
// Only if you need text output:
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

A diagram type that you did not register is still detected, and rendering it rejects with an `UNSUPPORTED_DIAGRAM` error. `startOnLoad` defaults to `false` on npm: call `mermaid.render()`, `mermaid.run()`, or `mermaid.initialize({ startOnLoad: true })`. If you already depend on `mermaid`, `mermaid/slim` exposes the exact same API as `@mermaid-js/mermaid-base`.

## Command line

```bash
npx mermaid@v13-beta render diagram.mmd --format ascii
```

## Feedback

[Open an issue](https://github.com/mermaid-js/mermaid/issues/new/choose) with **v13** in the title, the exact version (`npm ls mermaid`) and the diagram source.
