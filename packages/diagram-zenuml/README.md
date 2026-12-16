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

## Local participant artwork

The optional host icon path accepts structured artwork alongside Iconify packs. Register an eager
pack named `zenuml` with `registerIconPacks([{ name: 'zenuml', icons: pack }])`. Add a
`zenumlArtwork` object to the pack, keyed by the lower-case reserved participant annotation. For
example, an application can supply the following pack shape:

```js
const pack = {
  prefix: 'zenuml',
  icons: {},
  zenumlArtwork: {
    ec2: {
      viewBox: [0, 0, 24, 24],
      nodes: [{ tag: 'path', attrs: { d: 'M2 2H22L12 22Z', fill: '#123456' } }],
    },
  },
};
```

The registered pack takes precedence on that instance. Keep the icons extension registered for
Iconify packs or the API's icon-pack diagnostics. A matching structured glyph is drawn by ZenUML;
when none is supplied, the existing Iconify provider remains available.

Structured artwork accepts only groups and paths, checked paints, stroke width and fill rule, and
numeric offset/rotation data (`transform: { offset: [x, y], angle }`). Paint must be a solid
color or a supported SVG paint keyword. Gradient references, raw SVG, CSS, and external URLs are
rejected in structured artwork. Existing Iconify packs use the icon provider's safe simplification.
Without a matching host glyph, EC2, Lambda, VPC, RDS and Azure Functions use their built-in SVG
artwork. Other reserved symbols keep their empty slots. See `THIRD_PARTY_NOTICES` for sources.

## Text output

For text output with `mermaid-base` or `mermaid/slim`, register the diagram with its text renderer:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { zenuml } from '@mermaid-js/diagram-zenuml';
import { ascii } from '@mermaid-js/diagram-zenuml/ascii';

await mermaid.registerPlugins([{ ...zenuml, ascii }]);
```

Pass `{ format: 'ascii' }` to draw participant lifelines and nested frames. Calls point toward their recipient. Replies use dotted lines, asynchronous messages end in parentheses and object creation starts a lifeline at its box. Each guard or exception section spans the calls inside it. Set `styled: true` to receive semantic roles, declared participant and group colors, and label emphasis.

Text output numbers messages by default, just like SVG. With `config: { zenuml: { showSequenceNumbers: false } }`, the nested-call fixture looks like this in the default Unicode charset:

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
