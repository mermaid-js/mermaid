# @mermaid-js/diagram-mindmap

The mindmap plugin for Mermaid v13: parser, model, layout and SVG renderer for `mindmap`, plus the language facet at `@mermaid-js/diagram-mindmap/language`. Mindmaps are laid out with core's two-sided `tree` engine (`@mermaid-js/core/layout/tree`) unless config names another engine. The lazy text renderer draws a rooted outline with branch connectors.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-mindmap@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { mindmap } from '@mermaid-js/diagram-mindmap';

// Include the text entry when using format: 'ascii'.
import { ascii } from '@mermaid-js/diagram-mindmap/ascii';

await mermaid.registerPlugins([{ ...mindmap, ascii }]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.

## Text output

With `format: 'ascii'`, each node appears beneath its parent in source order. The grandchildren fixture renders as follows with the default Unicode charset.

```text
The root
└── child1
    ├── child2
    └── child3
```

With `ascii: { charset: 'ascii' }` the same diagram uses printable ASCII connectors.

```text
The root
`-- child1
    |-- child2
    `-- child3
```

Continuation lines align with their node's label. When an outline exceeds `ascii.maxWidth`, the renderer shortens its connectors. If the drawing still exceeds the limit, the result includes the whole drawing and an `ASCII_TOO_WIDE` warning. Explicit node shapes produce an `ASCII_SHAPE` warning. Plain renders group warnings for classes, icons and label emphasis. With `styled: true`, label runs carry bold and italic emphasis, and warnings identify remaining formatting losses.
