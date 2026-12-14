# @mermaid-js/diagram-wardley

The Wardley map plugin for Mermaid v13: parser, model, layout and SVG renderer for `wardley-beta`, plus the language facet at `@mermaid-js/diagram-wardley/language`. There is no text output (`format: 'ascii'`) for Wardley maps.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-wardley@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { wardley } from '@mermaid-js/diagram-wardley';

await mermaid.registerPlugins([wardley]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

Its options are v12's `wardley-beta` config section, read from `initialize()`, front matter and `%%{init}`.

> [!WARNING]
> APIs can change between builds. Pin an exact version.
