# @mermaid-js/diagram-zenuml

The ZenUML sequence diagram plugin for Mermaid v13: lexer, parser, model, layout and SVG renderer for `zenuml`. It draws ZenUML code-style sequence diagrams — participants, annotators, groups, synchronous and asynchronous messages, object creation, replies, comments, dividers, references and nested control-flow fragments (`if`/`else`, loops, `opt`, `par`, `try`/`catch`/`finally`, `critical`, `section`).

```
zenuml
  title Demo
  Alice->John: Hello John, how are you?
  John->Alice: Great!
```

`mermaid` already includes it. Install it yourself only when you use `mermaid/slim`. `@mermaid-js/diagram-zenuml@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import { createMermaid } from 'mermaid/slim';
import { zenuml } from '@mermaid-js/diagram-zenuml';

const mermaid = createMermaid({ diagrams: [zenuml] });
```

> [!WARNING]
> APIs can change between builds. Pin an exact version.

### Local participant artwork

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

Render with `zenuml.hostIcons: true`. Keep the existing icons extension registration when using
Iconify packs or the API's icon-pack diagnostics. A matching structured glyph is drawn by ZenUML;
when none is supplied, the existing Iconify provider remains available.

Structured artwork accepts only groups and paths, checked paints, stroke width and fill rule, and
numeric offset/rotation data (`transform: { offset: [x, y], angle }`). An icon can also supply a
bounded `gradients` array with user-space endpoints, optional gradient transform and ordered
stops. A paint of `{ gradient: index }` refers to that icon's gradient. Enable
`zenuml.hostIconGradients` to draw it. ZenUML delegates local IDs and definitions to the checked SVG
writer. Raw SVG, CSS, remote references, and original SVG IDs are outside the structured format.
The host supplies any artwork it is authorised to use; the package ships no brand assets for
these slots.
