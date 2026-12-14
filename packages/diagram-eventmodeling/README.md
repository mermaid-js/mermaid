# @mermaid-js/diagram-eventmodeling

The event modeling plugin for Mermaid v13: parser, model, layout and SVG renderer for `eventmodeling`, plus the language facet at `@mermaid-js/diagram-eventmodeling/language`. There is no text output (`format: 'ascii'`) for event models.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-eventmodeling@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base';
import { eventmodeling } from '@mermaid-js/diagram-eventmodeling';

await mermaid.registerPlugins([eventmodeling]);
```

> [!WARNING]
> APIs can change between builds. Pin an exact version.
