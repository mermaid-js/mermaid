# @mermaid-js/diagram-kanban

The kanban diagram plugin for Mermaid v13: parser, model, layout and SVG renderer for `kanban`, with columns, cards, their ticket, assignee and priority, and ticket links from `kanban.ticketBaseUrl`, plus the language facet at `@mermaid-js/diagram-kanban/language` and text output (`format: 'ascii'`) from `@mermaid-js/diagram-kanban/ascii`, loaded only for text renders.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-kanban@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { kanban } from '@mermaid-js/diagram-kanban';
// Optional: include for text output (`format: 'ascii'`):
import { ascii } from '@mermaid-js/diagram-kanban/ascii';

await mermaid.registerPlugins([{ ...kanban, ascii }]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
