# @mermaid-js/diagram-zenuml

The ZenUML sequence diagram plugin for Mermaid v13: lexer, parser, model, layout, SVG and text renderers for `zenuml`. It draws ZenUML code-style sequence diagrams — participants, annotators, groups, synchronous and asynchronous messages, object creation, replies, comments, dividers, references and nested control-flow fragments (`if`/`else`, loops, `opt`, `par`, `try`/`catch`/`finally`, `critical`, `section`).

```
zenuml
  title Demo
  Alice->John: Hello John, how are you?
  John->Alice: Great!
```

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-zenuml@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { zenuml } from '@mermaid-js/diagram-zenuml';

await mermaid.registerPlugins([zenuml]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.

## Text output

For text output with `mermaid-base` or `mermaid/slim`, register the diagram with its text renderer:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { zenuml } from '@mermaid-js/diagram-zenuml';
import { ascii } from '@mermaid-js/diagram-zenuml/ascii';

await mermaid.registerPlugins([{ ...zenuml, ascii }]);
```

Pass `{ format: 'ascii' }` to draw participant lifelines and nested frames. Calls point toward their recipient. Replies use dotted lines, asynchronous messages end in parentheses and object creation starts a lifeline at its box. Each guard or exception section spans the calls inside it. Set `styled: true` to receive semantic roles, declared participant and group colors, and label emphasis.

The nested-call fixture in the default Unicode charset:

```text
           ┌───┐        ┌───┐
           │ A │        │ B │
           │   │        │   │
●          └───┘        └───┘
┆            ┆            ┆
┆            ┆            ┆
┆ method()   ┆            ┆
┆            ┆            ┆
├───────────►┃            ┆
┆            ┃            ┆
┆           ┌alt───[x]────┼───────────┐
┆           │┃            ┆           │
┆           │┃            ┆           │
┆           │┃  method()  ┆           │
┆           │┃            ┆           │
┆           │┠───────────►┃           │
┆           │┃            ┃           │
┆           │┃            ┃selfCall() │
┆           │┃            ┃           │
┆           │┃            ┠────┐      │
┆           │┃            ┃    │      │
┆           │┃            ┃◄───┘      │
┆           │┃            ┃  X        │
┆           │┃            ┃           │
┆           │┃            ┠┄┄┄┄┄┐     │
┆           │┃            ┃     ┆     │
┆           │┃            ┃◄┄┄┄┄┘     │
┆           └╂────────────┼───────────┘
┆            ┃            ┆
```

With `ascii: { charset: 'ascii' }`:

```text
           +---+        +---+
           | A |        | B |
           |   |        |   |
o          +---+        +---+
:            :            :
:            :            :
: method()   :            :
:            :            :
+----------->I            :
:            I            :
:           +alt---[x]----+-----------+
:           |I            :           |
:           |I            :           |
:           |I  method()  :           |
:           |I            :           |
:           |+----------->I           |
:           |I            I           |
:           |I            IselfCall() |
:           |I            I           |
:           |I            +----+      |
:           |I            I    |      |
:           |I            I<---+      |
:           |I            I  X        |
:           |I            I           |
:           |I            +.....+     |
:           |I            I     :     |
:           |I            I<....+     |
:           ++------------+-----------+
:            I            :
```
