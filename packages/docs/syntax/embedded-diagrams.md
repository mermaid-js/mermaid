---
title: Embedded Diagrams
description: 'Nest any Mermaid diagram inside a flowchart node or state diagram state using mermaid id { … } blocks in Mermaid v13.'
outline: 'deep'
---

# Embedded Diagrams

::: tip
**New in Mermaid v13.** A `flowchart` or `stateDiagram-v2` node can contain an entire diagram of any Mermaid type — including `sequenceDiagram`, `erDiagram`, `classDiagram`, `mindmap`, `json`, or another `flowchart`.
:::

Each `mermaid <id> { … }` block renders as a self-contained node box with an optional header title, and outer edges connect directly to `<id>`:

```mermaid-example
flowchart LR
    Start([Request]) --> auth
    mermaid auth["Auth Handshake"] {
      sequenceDiagram
        Client->>IdP: Credentials
        IdP-->>Client: Signed JWT
    }
    auth --> Dashboard([App])
```

---

## Syntax

```text
mermaid <id>["Optional Title"] {
  <any complete Mermaid diagram>
}
```

- **`<id>`** (required): Unique node or state identifier so edges can point to or from the block (`Start --> auth`).
- **`["Optional Title"]`**: Displayed in a header strip at the top of the frame.
- **Inner diagram body**: Any valid Mermaid diagram, indented however you prefer. Its own YAML frontmatter or `config:` can set its diagram section only (such as `sequence:` in an embedded sequence diagram). The theme, the fonts and every other top-level key come from the host diagram; an inner `theme: dark` is ignored with an `EMBED_CONFIG_IGNORED` warning. Shared leading indentation is stripped automatically before parsing.
- **Nesting**: Flowcharts and state diagrams can nest blocks up to **4 levels deep**.
- **Braces in the body**: a line that starts with `}` closes the block unless an earlier line of the body ended in `{`. In an embedded `json` body, end the line after each `{`, so its `}` is matched.

An embedded diagram sets its own section in its frontmatter. Here the inner sequence diagram turns off the mirrored actors, and takes its theme from the flowchart around it:

```mermaid-example
flowchart LR
    Start([Request]) --> auth
    mermaid auth["Auth Handshake"] {
      ---
      config:
        sequence:
          mirrorActors: false
      ---
      sequenceDiagram
        Client->>IdP: Credentials
        IdP-->>Client: Signed JWT
    }
    auth --> Dashboard([App])
```

---

## Inside Subgraphs & State Diagrams

Embedded blocks work inside `subgraph` containers, accept `classDef` / `class` / `style` on `<id>`, and act as states inside `stateDiagram-v2`:

```mermaid-example
stateDiagram-v2
    [*] --> Idle
    Idle --> checkout : Begin order
    mermaid checkout["Checkout Pipeline"] {
      flowchart LR
        Cart --> Pay --> Receipt
    }
    checkout --> [*] : Complete
```
