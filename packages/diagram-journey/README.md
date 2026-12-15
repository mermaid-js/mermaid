# @mermaid-js/diagram-journey

The user journey diagram plugin for Mermaid v13: parser, model, layout, SVG and text renderers for `journey`, plus the language facet at `@mermaid-js/diagram-journey/language`.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-journey@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { journey } from '@mermaid-js/diagram-journey';

await mermaid.registerPlugins([journey]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.

## Text rendering

For text output with `mermaid-base` or `mermaid/slim`, register the diagram with its text renderer:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { journey } from '@mermaid-js/diagram-journey';
import { ascii } from '@mermaid-js/diagram-journey/ascii';

await mermaid.registerPlugins([{ ...journey, ascii }]);
```

Each task shows its resolved score and participating actors in the order written. [Example source](https://github.com/mermaid-js/mermaid/blob/develop/e2e/diagrams/journey/baseline/actors/legend.mmd).

With `ascii.charset` set to `unicode`

```text
Legend

Everyone
Meet   5  ●●●●●  Ann, Bob, Cid, Dee, 42, 7
Talk   3  ●●●  Eve, Ann
Leave  4  ●●●●  An unusually long participant name,
  Supercalifragilisticexpialidocious
```

With `ascii.charset` set to `ascii`

```text
Legend

Everyone
Meet   5  *****  Ann, Bob, Cid, Dee, 42, 7
Talk   3  ***  Eve, Ann
Leave  4  ****  An unusually long participant name,
  Supercalifragilisticexpialidocious
```
