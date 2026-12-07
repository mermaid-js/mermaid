# @mermaid-js/diagram-zenuml

The ZenUML sequence diagram plugin for Mermaid v13: lexer, parser, model, layout, SVG renderer and text output for `zenuml`, plus the language facet at `@mermaid-js/diagram-zenuml/language`. It draws ZenUML code-style sequence diagrams — participants, annotators, groups, synchronous and asynchronous messages, object creation, replies, comments, dividers, references and nested control-flow fragments (`if`/`else`, loops, `opt`, `par`, `try`/`catch`/`finally`, `critical`, `section`). Text output (`format: 'ascii'`) is the separate entry `@mermaid-js/diagram-zenuml/ascii`.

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
