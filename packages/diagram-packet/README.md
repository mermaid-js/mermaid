# @mermaid-js/diagram-packet

The packet diagram plugin for Mermaid v13: parser, model, layout and SVG renderer for `packet` (and the older `packet-beta`), plus the language facet at `@mermaid-js/diagram-packet/language` and text output (`format: 'ascii'`) from `@mermaid-js/diagram-packet/ascii`, which loads only for a text render.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-packet@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base';
import { packet } from '@mermaid-js/diagram-packet';

await mermaid.registerPlugins([packet]);
```

> [!WARNING]
> APIs can change between builds. Pin an exact version.
