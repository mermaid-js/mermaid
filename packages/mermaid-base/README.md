# @mermaid-js/mermaid-base

> [!NOTE]
> Mermaid v13 is published under the npm tag `v13-beta`.

The Mermaid v13 public API (`createMermaid`, `render`, `prepare`, `renderSync`, `preload`, `parse`, `run`, `mount`), registry, first-party detectors and DOM adapter, with no diagram packages bundled.

Install only the diagram packages you need:

```bash
npm install @mermaid-js/mermaid-base@v13-beta @mermaid-js/diagram-flowchart@v13-beta --save-exact
```

```js
import { createMermaid } from '@mermaid-js/mermaid-base';
import { flowchart } from '@mermaid-js/diagram-flowchart';

const mermaid = createMermaid({ diagrams: [flowchart] });
const { svg } = await mermaid.render('id', 'flowchart LR\n  A --> B');
```

To load diagrams on first use, pass loaders keyed by diagram id:

```js
import { createMermaid } from '@mermaid-js/mermaid-base';

const mermaid = createMermaid({
  diagrams: {
    flowchart: () => import('@mermaid-js/diagram-flowchart'),
    sequence: () => import('@mermaid-js/diagram-sequence'),
  },
});
```

Every first-party diagram type is still detected in v12 order; rendering a type that was not passed rejects with `UNSUPPORTED_DIAGRAM`. There is no default instance and nothing runs on page load.
