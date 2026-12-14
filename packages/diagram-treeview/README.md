# @mermaid-js/diagram-treeview

The tree view plugin for Mermaid v13: parser, model, row layout and SVG renderer for `treeView-beta` (box-drawn input as `tree` prints it included), text output at `@mermaid-js/diagram-treeview/ascii` (`format: 'ascii'`), and the language facet at `@mermaid-js/diagram-treeview/language`. The built-in file and folder icons are drawn by the package; other icons (`icon(pack:name)`, `defaultIconPack`, the icon maps) need an icons extension such as `@mermaid-js/plugin-icons`.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-treeview@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { treeView } from '@mermaid-js/diagram-treeview';
// Optional: include for text output (`format: 'ascii'`):
import { ascii } from '@mermaid-js/diagram-treeview/ascii';

await mermaid.registerPlugins([{ ...treeView, ascii }]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
