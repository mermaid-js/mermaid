---
title: TeX Math
description: 'Render TeX mathematical expressions to crisp SVG paths in Mermaid v13 diagrams using @mermaid-js/plugin-math.'
outline: 'deep'
---

# TeX Math

Mermaid renders TeX expressions wrapped in `$$…$$` to standalone **SVG `<path>` glyphs** using `@mermaid-js/plugin-math`. Math is excluded from the standard `mermaid` package and pre-registered out of the box in **`@mermaid-js/mermaid-max`**.

- **Zero external CSS:** No KaTeX stylesheets or browser MathML quirks — formulas render identically across Chrome, Safari, Firefox, Node.js, Workers, and exported SVGs.
- **Lazy loaded:** The MathJax typesetter chunk loads on demand only when a diagram actually contains `$$…$$`.

## Install & Register

```bash
npm install mermaid @mermaid-js/plugin-math
```

```ts
import mermaid from 'mermaid';
import { math } from '@mermaid-js/plugin-math';

await mermaid.registerPlugins([math]);
mermaid.initialize({ startOnLoad: false });
```

*(If you are using `@mermaid-js/mermaid-base`, register `math` the same way, on its default `mermaid` export or on an instance from `createMermaid()`. If you are using `@mermaid-js/mermaid-max`, math is already registered.)*

## Examples

### Flowchart (Nodes, Edge Labels, Cases & Matrices)

Wrap labels containing TeX in double quotes (`"…"`):

```mermaid-example
flowchart LR
    A["$$x^2$$"] -->|"$$\sqrt{x+3}$$"| B("$$\frac{1}{2}$$")
    A -->|"$$\overbrace{a+b+c}^{\text{sum}}$$"| C("$$\pi r^2$$")
    B --> D["$$x = \begin{cases} a & \text{if } b \\ c & \text{if } d \end{cases}$$"]
    C --> E["$$x(t)=c_1\begin{bmatrix}-\cos t+\sin t\\ 2\cos t \end{bmatrix}e^{2t}$$"]
```

### Mixing Text & Inline Formulas

You can combine normal label text with one or more `$$…$$` expressions inside the same label:

```mermaid-example
flowchart TD
    In["Input vector $$\mathbf{x} \in \mathbb{R}^d$$"] --> Attn["Attention $$\text{softmax}\!\left(\frac{QK^\top}{\sqrt{d_k}}\right)V$$"]
    Attn --> Loss["Cross-entropy $$-\sum_i y_i \log \hat{y}_i$$"]
```

### Sequence Diagram

Math works in participant aliases, messages, and notes:

```mermaid-example
sequenceDiagram
    autonumber
    participant A as $$\alpha$$
    participant B as $$\beta$$
    A->>B: Solve $$\sqrt{2+2}$$
    B-->>A: Return $$2$$
    Note right of B: $$\sqrt{2+2} = \sqrt{4} = 2$$
```

### State & Class Diagrams

```mermaid-example
stateDiagram-v2
    [*] --> Idle
    Idle --> Charging: $$V_{\text{in}} > 5\text{ V}$$
    Charging --> Full: $$I < 0.05\,C$$
    Full --> [*]
```

## Tips & Quoting

- **Always quote flowchart labels** (`A["$$…$$"]`) so TeX braces `{}` and brackets `[]` are not parsed as Mermaid node shapes.
- **Standalone SVG export:** Because glyphs are emitted as SVG `<path>` elements, rendered diagrams work directly in `sharp`, `resvg`, PDF pipelines, and GitHub Markdown without loading external web fonts or CSS.

## Migrating from v12

In v12, Mermaid rendered math through KaTeX / MathML and exposed `legacyMathML` and `forceLegacyMathML` (requiring you to bundle `katex.min.css`). In v13:

1. Install and register `@mermaid-js/plugin-math`.
2. Remove `legacyMathML`, `forceLegacyMathML`, and any `<link href="…/katex.min.css">` tags — they are no longer needed.
