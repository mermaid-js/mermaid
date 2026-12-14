# @mermaid-js/diagram-info

The info diagram plugin for Mermaid v13: parser, model and renderer for `info`, which draws the version of `mermaid` (`v13.0.0`, for example), as SVG or as text (`format: 'ascii'`, from `@mermaid-js/diagram-info/ascii`). The language facet is at `@mermaid-js/diagram-info/language`.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-info@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { info } from '@mermaid-js/diagram-info';
// Optional: include for text output (`format: 'ascii'`):
import { ascii } from '@mermaid-js/diagram-info/ascii';

await mermaid.registerPlugins([{ ...info, ascii }]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
