# @mermaid-js/diagram-zenuml

The ZenUML sequence diagram plugin for Mermaid v13: lexer, parser, model, layout and SVG renderer for `zenuml`. It draws ZenUML code-style sequence diagrams — participants, annotators, groups, synchronous and asynchronous messages, object creation, replies, comments, dividers, references and nested control-flow fragments (`if`/`else`, loops, `opt`, `par`, `try`/`catch`/`finally`, `critical`, `section`).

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
