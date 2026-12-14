# @mermaid-js/mermaid-base

> [!NOTE]
> Mermaid v13 is published under the npm tag `v13-beta`.

The Mermaid v13 public API (`mermaid`, `createMermaid`, `render`, `prepare`, `renderSync`, `preload`, `parse`, `run`, `mount`, `registerPlugins`), registry, first-party detectors and DOM adapter, with no diagram packages bundled. Shares the exact same public API as `mermaid` and `@mermaid-js/mermaid-max`.

Install only the diagram packages you need:

```bash
npm install @mermaid-js/mermaid-base@v13-beta @mermaid-js/diagram-flowchart@v13-beta --save-exact
```

Register diagrams eagerly via `registerPlugins()`:

```js
import mermaid from '@mermaid-js/mermaid-base';
import { flowchart } from '@mermaid-js/diagram-flowchart';

await mermaid.registerPlugins([flowchart]);
const { svg } = await mermaid.render('id', 'flowchart LR\n  A --> B');
```

To load diagrams on first use (so bundlers split each diagram into its own chunk), pass lazy `{ id, loader }` entries (with an optional lazy `ascii` loader for text output):

```js
import mermaid from '@mermaid-js/mermaid-base';

await mermaid.registerPlugins([
  { id: 'flowchart', loader: () => import('@mermaid-js/diagram-flowchart') },
  {
    id: 'sequence',
    loader: () => import('@mermaid-js/diagram-sequence'),
    ascii: () => import('@mermaid-js/diagram-sequence/ascii'),
  },
]);
const { svg } = await mermaid.render('id', 'flowchart LR\n  A --> B');
```

Every first-party diagram type is still detected in v12 order; rendering a type that was not registered rejects with `UNSUPPORTED_DIAGRAM`. `startOnLoad` defaults to `false` on npm. Use zero-arg `createMermaid()` when you need an isolated instance with its own registry and config.
