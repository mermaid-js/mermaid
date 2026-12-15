# @mermaid-js/diagram-class

The class diagram plugin for Mermaid v13: parser, model, layout, SVG and text renderers for both `classDiagram` and `classDiagram-v2`, plus the language facet at `@mermaid-js/diagram-class/language`.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-class@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { classDiagram } from '@mermaid-js/diagram-class';

await mermaid.registerPlugins([classDiagram]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.

## Text rendering

For text output with `mermaid-base` or `mermaid/slim`, register the diagram with its text renderer:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { classDiagram } from '@mermaid-js/diagram-class';
import { ascii } from '@mermaid-js/diagram-class/ascii';

await mermaid.registerPlugins([{ ...classDiagram, ascii }]);
```

Pass `{ format: 'ascii' }` to render class compartments and relationship endpoints. The diamond marks the owner and each multiplicity sits next to its endpoint.

```mermaid
classDiagram
  direction LR
  class Order {
    +id
    +total()
  }
  Order "1" *-- "*" Line
```

With `ascii.charset` set to `unicode`

```text
┌──────────┐      ┌──────┐
│  Order   │      │ Line │
├──────────┤      ├──────┤
│ +id      ├◆─────┤      │
├──────────┤      ├──────┤
│ +total() │ 1  * │      │
└──────────┘      └──────┘

─◆ composition (owner)
```

With `ascii.charset` set to `ascii`

```text
+----------+      +------+
|  Order   |      | Line |
+----------+      +------+
| +id      +*-----+      |
+----------+      +------+
| +total() | 1  * |      |
+----------+      +------+

-* composition (owner)
```

The full relationship example includes inheritance, aggregation, a lollipop interface and labels at both ends. See its [Unicode drawing](https://github.com/mermaid-js/mermaid/blob/develop/packages/conformance/ascii/class/cardinality-past-markers.unicode.txt) and [ASCII drawing](https://github.com/mermaid-js/mermaid/blob/develop/packages/conformance/ascii/class/cardinality-past-markers.ascii.txt).
