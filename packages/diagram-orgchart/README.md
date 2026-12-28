# @mermaid-js/diagram-orgchart

The organization chart diagram plugin for Mermaid v13. The standard `mermaid` package includes
it. For `@mermaid-js/mermaid-base`, install and register the diagram explicitly:

```js
import mermaid from '@mermaid-js/mermaid-base';
import { orgchart } from '@mermaid-js/diagram-orgchart';

await mermaid.registerPlugins([orgchart]);
const { svg } = await mermaid.render('org', 'orgchart\n  CEO\n    Engineering');
```

The `orgchart-beta` keyword is also accepted.

For text output, also import `ascii` from `@mermaid-js/diagram-orgchart/ascii` and register
`{ ...orgchart, ascii }`.

Text output uses cell-measured boxes, aligned reporting levels and staff beside their manager's
stem. It supports Unicode and plain ASCII borders and the `ascii.padding` spacing presets.
