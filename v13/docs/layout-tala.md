# The TALA layout

`layout: tala` lays a diagram out with TALA, the layout engine of [D2](https://d2lang.com), ported to
TypeScript as the optional package `@mermaid-js/layout-tala` (D783). TALA places nodes to keep edges
short and straight, routes every edge at right angles and keeps labels clear of nodes and other
edges. It tries several random starts (seeds) and keeps the best drawing.

```mermaid
---
config:
  layout: tala
---
flowchart LR
  A[Client] --> B[Cache]
  B -->|miss| C[API]
  C --> D[(Database)]
  B --> B
```

Flowchart is the diagram type TALA is checked on. Other graph diagrams (class, state, ER and the
rest) can name it too; their checks come later (#1483).

> **Status.** The package is not published yet: it ships when its licence is settled (D783). Until
> then it is built from this repository.

## Using it

Register the package once, as you register `@mermaid-js/layout-elk`:

```js
import mermaid from 'mermaid';
import talaLayouts from '@mermaid-js/layout-tala';

mermaid.registerLayoutLoaders(talaLayouts);
```

Then name the layout in front matter, in a directive or in `initialize`:

```yaml
config:
  layout: tala
```

Without the package, `layout: tala` draws with the built-in `layered` engine and warns
`LAYOUT_UNKNOWN`. The engine loads the first time a diagram names it, so a page that never uses
it pays nothing for it.

## Config

| Key | Default | Meaning |
| --- | --- | --- |
| `tala.seeds` | `[1, 2, 3]` | The seeds. TALA lays the diagram out once for each, one after another, and keeps the best result. 1 to 16 distinct integers. More seeds take longer; one seed is about a third of the default's time. |

The default seeds are D2's (D787).

## What TALA does with a flowchart

- **Directions.** `TD`, `LR`, `BT` and `RL`, and a subgraph's own `direction`, are TALA's
  directions.
- **Shapes.** Each flowchart shape is laid out as the nearest shape D2 has: a stadium as an
  oval, a database as a cylinder, a diamond as a diamond. A shape D2 does not have is laid out as
  a rectangle. Edges always end on the outline the flowchart draws.
- **Grown nodes.** TALA makes a node bigger when its sides are too short for the edges that meet
  it, for example a node with a self-loop and several edges to one neighbour. The flowchart draws
  the node at the grown size (D785).
- **Edges.** Routes are TALA's, at right angles. The diagram's `curve` is applied to them, as
  with ELK.
- **Pins.** Not yet: pinning a node with `A@{ x, y }` or `tala.pins` comes with #1482. Until then `x` and `y` in a node's shape data are ignored.

## When TALA cannot lay a diagram out

A diagram is never left undrawn. When TALA stops, `layered` draws the diagram and the render
warns:

| Warning | When |
| --- | --- |
| `TALA_WORK_LIMIT` | Every seed used more work than TALA allows. Large diagrams reach it: TALA is meant for diagrams of up to a few hundred nodes, and it is much slower than `layered` (D787). |
| `TALA_FAILED` | Every seed failed one of TALA's own checks, or the port stopped on an internal error. |
| `TALA_INPUT` | The graph is beyond TALA's limits (10,000 nodes, 50,000 edges). |
| `TALA_SEEDS_INVALID` | `tala.seeds` is not a list of 1 to 16 integers. The default seeds are used. |

## Text output

Text output (`format: 'ascii'`) always lays out with `layered`, whatever layout is named, and
warns `ASCII_DROPPED` once (D179). TALA is not loaded.

## How it differs from D2

The engine and the choice among seeds match D2's TALA exactly: the port is checked against D2's
own results, coordinate for coordinate (`packages/conformance/src/tala/`). D2 also adjusts some
drawings after the layout for things only D2 has (`near` keys, D2's own label positions, step
shapes, D2's SVG exporter); Mermaid has none of them, so those steps are not ported. D785 lists
them.
