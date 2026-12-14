# @mermaid-js/diagram-sequence

The sequence diagram plugin for Mermaid v13: parser, model, layout and SVG renderer, plus text output from `@mermaid-js/diagram-sequence/ascii` and the language facet at `@mermaid-js/diagram-sequence/language`.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-sequence@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base';
import { sequence } from '@mermaid-js/diagram-sequence';

await mermaid.registerPlugins([sequence]);
```

> [!WARNING]
> APIs can change between builds. Pin an exact version.
