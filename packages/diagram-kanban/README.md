# @mermaid-js/diagram-kanban

The kanban diagram plugin for Mermaid v13: parser, model, layout and SVG renderer for `kanban`, with columns, cards, their ticket, assignee and priority, and ticket links from `kanban.ticketBaseUrl`, plus the language facet at `@mermaid-js/diagram-kanban/language` and text output (`format: 'ascii'`) from `@mermaid-js/diagram-kanban/ascii`, loaded only for text renders.

`mermaid` already includes it. Install it yourself only when you use `mermaid/slim`. `@mermaid-js/diagram-kanban@v13-alpha` is the version the newest `mermaid@v13-alpha` depends on:

```js
import { createMermaid } from 'mermaid/slim';
import { kanban } from '@mermaid-js/diagram-kanban';

const mermaid = createMermaid({ diagrams: [kanban] });
```

> [!WARNING]
> APIs can change between builds. Pin an exact version.
