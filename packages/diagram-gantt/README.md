# @mermaid-js/diagram-gantt

The gantt plugin for Mermaid v13: parser, model, schedule, layout, SVG and text renderers for `gantt`, plus the language facet at `@mermaid-js/diagram-gantt/language`.

Dates, `today` and the time axis use the host time zone, as in v12. The instant a chart treats as now is the `now` render option (a number or `Date`; `mermaid` defaults it to `Date.now()` at each call), so a test or a server render can pin it.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-gantt@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { gantt } from '@mermaid-js/diagram-gantt';

await mermaid.registerPlugins([gantt]);
const { svg } = await mermaid.render('plan', 'gantt\n  a :a1, 2024-01-01, 3d', { now: Date.now() });
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.

## Text rendering

For text output with `mermaid-base` or `mermaid/slim`, register the diagram with its text renderer:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { gantt } from '@mermaid-js/diagram-gantt';
import { ascii } from '@mermaid-js/diagram-gantt/ascii';

await mermaid.registerPlugins([{ ...gantt, ascii }]);
```

The scheduler places each section’s tasks on a common date axis. Milestones, vertical markers and today have separate rows. This [example](https://github.com/mermaid-js/mermaid/blob/develop/e2e/diagrams/gantt/baseline/features/milestones-and-vert.mmd) fixes the render instant at local midnight on January 5, 2024.

With `ascii.charset` set to `unicode`

```text
                      2024-01-02      2024-01-05      2024-01-08      2024-01-11
                      ┴───────────────┴───────────────┴───────────────┴
Plan
Kick-off [milestone]  ◆ 2024-01-02
Work                  ███████████████████████████ 2024-01-02 .. 2024-01-07
Gate [vertical]                       │ 2024-01-05
Done [milestone]                                 ◆ 2024-01-07
Later
Polish                                           ████████████████
2024-01-07 .. 2024-01-10
Freeze [vertical]                                                     │
2024-01-11
Today                                 │
```

With `ascii.charset` set to `ascii`

```text
                      2024-01-02      2024-01-05      2024-01-08      2024-01-11
                      +---------------+---------------+---------------+
Plan
Kick-off [milestone]  * 2024-01-02
Work                  ########################### 2024-01-02 .. 2024-01-07
Gate [vertical]                       | 2024-01-05
Done [milestone]                                 * 2024-01-07
Later
Polish                                           ################
2024-01-07 .. 2024-01-10
Freeze [vertical]                                                     |
2024-01-11
Today                                 |
```
