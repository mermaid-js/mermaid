# @mermaid-js/diagram-cynefin

The Cynefin diagram plugin for Mermaid v13: parser, model, layout and SVG renderer for `cynefin-beta`, plus the language facet at `@mermaid-js/diagram-cynefin/language`. The `/ascii` entry renders the diagram in a terminal.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-cynefin@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { cynefin } from '@mermaid-js/diagram-cynefin';

await mermaid.registerPlugins([cynefin]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.


## Text output

The framework places Confusion between the two pairs of outer domains. Each item appears inside its domain. Transitions follow the framework in declaration order, including repeated transitions and their labels.

The [example diagram](https://github.com/mermaid-js/mermaid/blob/develop/e2e/diagrams/cynefin/pr-check/should-render-a-cynefin-diagram-with-transitions.mmd) renders with Unicode drawing glyphs by default.

```text
Strategy Categorization
┌──────────────────────────────┬──────────────────────────────┐
│           Complex            │         Complicated          │
│   Probe → Sense → Respond    │  Sense → Analyse → Respond   │
│      Emergent Practices      │        Good Practices        │
│       Market research        │     Competitive analysis     │
└────────────────────────┬─────┴─────┬────────────────────────┘
                         │ Confusion │
                         │ Disorder  │
┌────────────────────────┴─────┬─────┴────────────────────────┐
│           Chaotic            │            Clear             │
│    Act → Sense → Respond     │ Sense → Categorise → Respond │
│       Novel Practices        │        Best Practices        │
│      Crisis management       │       Standard pricing       │
└──────────────────────────────┴──────────────────────────────┘
Complex → Complicated  Pattern identified
Complicated → Clear  Best practice codified
Clear → Chaotic  Complacency
Chaotic → Complex  Stabilized
```

With `ascii: { charset: 'ascii' }` the drawing uses ASCII marks.

```text
Strategy Categorization
+--------------------------------+--------------------------------+
|            Complex             |          Complicated           |
|   Probe -> Sense -> Respond    |  Sense -> Analyse -> Respond   |
|       Emergent Practices       |         Good Practices         |
|        Market research         |      Competitive analysis      |
+--------------------------+-----+-----+--------------------------+
                           | Confusion |
                           | Disorder  |
+--------------------------+-----+-----+--------------------------+
|            Chaotic             |             Clear              |
|    Act -> Sense -> Respond     | Sense -> Categorise -> Respond |
|        Novel Practices         |         Best Practices         |
|       Crisis management        |        Standard pricing        |
+--------------------------------+--------------------------------+
Complex -> Complicated  Pattern identified
Complicated -> Clear  Best practice codified
Clear -> Chaotic  Complacency
Chaotic -> Complex  Stabilized
```
