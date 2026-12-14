# @mermaid-js/diagram-agentflow

The agentflow diagram plugin for Mermaid v13: lexer, parser, model, the layout and the SVG renderer for `agentflow` (its alias is `agentflow-beta`), with its six vertex shapes (task, tool, input, decision, refdoc, action), connectors, flows and collapsed-flow cards, `global` blocks, the three link semantics (`-->`, `--x`, `-.-`) and v12's kind and flow palette, plus `semanticModel()` for tool builders and the language facet at `@mermaid-js/diagram-agentflow/language`. Text output (`format: 'ascii'`, both charsets) is the lazily loaded `@mermaid-js/diagram-agentflow/ascii` entry: each kind as flowchart's text form, flows as frames with their title, collapsed flows as boxes marked `+`.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-agentflow@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base';
import { agentflow } from '@mermaid-js/diagram-agentflow';

await mermaid.registerPlugins([agentflow]);
```

> [!WARNING]
> APIs can change between builds. Pin an exact version.
