# @mermaid-js/diagram-cynefin

The Cynefin diagram plugin for Mermaid v13: parser, model, layout and SVG renderer for `cynefin-beta`, plus the language facet at `@mermaid-js/diagram-cynefin/language`. There is no text output (`format: 'ascii'`) for Cynefin diagrams.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-cynefin@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base';
import { cynefin } from '@mermaid-js/diagram-cynefin';

await mermaid.registerPlugins([cynefin]);
```

> [!WARNING]
> APIs can change between builds. Pin an exact version.
