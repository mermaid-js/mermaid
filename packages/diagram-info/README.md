# @mermaid-js/diagram-info

The info diagram plugin for Mermaid v13: parser, model and renderer for `info`, which draws the version of `mermaid` (`v13.0.0`, for example), as SVG or as text (`format: 'ascii'`, from `@mermaid-js/diagram-info/ascii`). The language facet is at `@mermaid-js/diagram-info/language`.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-info@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base';
import { info } from '@mermaid-js/diagram-info';

await mermaid.registerPlugins([info]);
```

> [!WARNING]
> APIs can change between builds. Pin an exact version.
