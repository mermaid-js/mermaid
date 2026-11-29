# The TALA layout

<!-- cspell:ignore Terrastruct Cephes -->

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

Flowchart is the diagram type TALA is checked on. The other graph diagrams (class, state, ER,
requirement, use case and agentflow, and mindmap and architecture, which use TALA only when it is
named) can name it too, and pass the same checks (D789).

> **Status.** The package is not published yet. Until it is, it is built from this repository.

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
| `tala.pins` | none | Pins nodes by id: `{ A: { x: 40, y: 120 } }`. See [Pinning nodes](#pinning-nodes). |

The default seeds are D2's (D787).

**Seeds from several config sources are joined.** Config sources merge lists by union, as v12 did.
`initialize({ tala: { seeds: [1] } })` and a diagram whose front matter says `seeds: [7]` run
seeds 1 and 7, not seed 7 alone. That is why the key has no default in the schema: a default list
would be added to every list an author writes.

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
- **Pins.** An author can fix a node's position: see [Pinning nodes](#pinning-nodes).

### What TALA does not read

TALA places and spaces nodes by its own rules. These parts of a flowchart have no effect with
`layout: tala`, and give no warning:

| Ignored | What an author wrote |
| --- | --- |
| The length of a link | The extra dashes of `--->` or `====>` (a link's minimum length in ranks). Every link is as long as TALA makes it. |
| `nodeSpacing`, `rankSpacing` | The `flowchart` spacing keys, and the same keys of the other graph diagrams. TALA's own gaps are used. |
| A subgraph's padding and title position | `flowchart.subGraphTitleMargin` and the padding the diagram gives a group. TALA pads a group by 60 px and puts its title where it has room. |
| The available width | A drawing is not turned or narrowed to fit the width it is given. |
| The side a line names | Architecture's `L`, `R`, `T` and `B`: see [The other diagram types](#the-other-diagram-types). |

## Pinning nodes

A pinned node is placed where the author says, and TALA lays everything else out around it
(D784). There are two ways to say it. Both work in a diagram that names `layout: tala`.

```mermaid
---
config:
  layout: tala
  tala:
    pins:
      D: { x: 420, y: 200 }
---
flowchart LR
  A@{ x: 0, y: 120 }
  B@{ x: 200, y: 0 }
  A --> B --> C --> D
```

- **In the diagram** (flowchart and agentflow): `A@{ x: 40, y: 120 }`. It can sit with the other
  shape data: `B@{ shape: diamond, label: "Check", x: 260, y: 20 }`.
- **In the config, for every graph diagram:** `tala.pins`, a map from a node's id to `{ x, y }`.
  In a class diagram the id is the class name, in an ER diagram the entity name, in a
  requirement diagram the requirement or element name, in a mind map the node's id, in a use
  case diagram the id of the element.
- If a node has both, the one in the diagram wins.

`x` and `y` are the **top-left corner** of the node's box, in whole pixels of the diagram. They can
be negative. **Pinned nodes can be at most 30,000 px apart.** TALA draws nothing wider or taller
than 30,000 px, although each value may be as large as 1,000,000,000: with pins further apart
than that, `layered` draws the diagram and the render warns `TALA_FAILED` and
`LAYOUT_PIN_IGNORED`. Both are needed: a node with only one is not pinned. This is how D2's `top` and
`left` read; it may change to the centre of the box before beta (D784), so do not rely on it for
long. The drawing is moved so that it starts at the diagram padding, so the SVG coordinates are
not the numbers you wrote: pinned nodes keep their positions relative to each other.

What TALA does with them, as D2's TALA does it:

- Pinned nodes that overlap stay where they are and overlap.
- **A pin inside a subgraph is relative to the subgraph.** The node lands at the subgraph's
  top-left corner, plus 60 px of padding, plus the pin, and the subgraph lands wherever the
  layout puts it, so such a node is not at the position you wrote (D791). A node pinned far from
  its group's other members can end up outside the group.
- Subgraphs, agentflow flows and connectors cannot be pinned. `x` and `y` written on one of them
  in the diagram (`G@{ x: 0, y: 0 }`) are ignored without a warning. The same id in `tala.pins`
  is no node, and warns `PIN_UNKNOWN_NODE`.
- A C4 diagram (beta) always uses `layered` and takes no pins.

Problems are warnings and never stop the drawing:

| Code | Meaning |
| --- | --- |
| `PIN_INVALID` | `x` or `y` is missing, is not an integer, or is beyond 1,000,000,000 either way (D2's range for `top` and `left`), or `tala.pins` is not a map. The block does not pin the node (an earlier whole pin of the same node stays). |
| `PIN_UNKNOWN_NODE` | `tala.pins` names an id that is not a node (a group is none). The entry is ignored. |
| `LAYOUT_PIN_IGNORED` | The layout that draws does not place pins: `layered`, `tree`, `compass` and ELK ignore them. Also when `layout: tala` is named and TALA could not lay the diagram out, so that `layered` drew it: the warning then follows `TALA_WORK_LIMIT`, `TALA_FAILED` or `TALA_INPUT`. |

Text output (`format: 'ascii'`) ignores pins without this warning: pixels mean nothing on the
character grid.

## The other diagram types

Every graph diagram draws a node TALA grew at the grown size and brings each edge to the outline it
draws (D789). What TALA cannot honour, per type:

| Type | Not honoured |
| --- | --- |
| Class, ER | The end labels (multiplicities, cardinalities) are TALA's, moved along their line where two would overlap. |
| Use case | An actor keeps the size of its glyph and name; a line meets the actor's measured box, not the grown box TALA gave it. |
| Mindmap | The tree shape of the default `tree` layout. TALA lays the map out as a graph. |
| Architecture | TALA does not place the services by the sides a line names (`L`, `R`, `T`, `B`), and it ignores `align`. After the layout, `honourSides` draws each line again so that it leaves and enters the service by the side it names, as with `layered`. A `{group}` end meets the service, not the group. The render warns `ARCHITECTURE_PLACEMENT_IGNORED`. Without the package registered, `compass` draws the diagram as it does by default, and the render warns `LAYOUT_UNKNOWN` only (D792). |

## When TALA cannot lay a diagram out

A diagram is never left undrawn. When TALA stops, `layered` draws the diagram and the render
warns:

| Warning | When |
| --- | --- |
| `TALA_INPUT` | The diagram has more than 200 nodes and subgraphs together, or more than 200 edges (D790). TALA is not started. |
| `TALA_WORK_LIMIT` | Every seed used more work than TALA allows. |
| `TALA_FAILED` | Every seed failed one of TALA's own checks (a drawing wider or taller than 30,000 px is one), or the port stopped on an internal error. |
| `TALA_SEEDS_INVALID` | `tala.seeds` is not a list of 1 to 16 integers. The default seeds are used. |

A seed that fails is left out, and the others still decide: these warnings are for a diagram on
which every seed failed. The warning is then the first failed seed's. When seed 1 fails a check and
seeds 2 and 3 run out of work, the render warns `TALA_FAILED`, not `TALA_WORK_LIMIT`.

### How large a diagram TALA takes

TALA is much slower than `layered`, and its time grows quickly with the number of nodes and with
the edges that close cycles. The port has no way to stop a layout that takes too long, so a
render gives TALA only a diagram of **at most 200 nodes and subgraphs together, and at most 200
edges** (D790). A larger one is drawn by `layered` at once, with `TALA_INPUT`.

Inside that limit a layout can still take long, and the edges that close cycles are what costs.
Measured with the default three seeds against a tree-like flowchart of 184 nodes (D790): a tree
of 200 nodes takes 4 to 7 times as long, a graph of 100 nodes and 125 edges about 14 times, and
one of 150 nodes and 188 edges about 38 times. `layered` is thousands of times faster on all of
them. One seed (`tala.seeds: [1]`) takes about a third of the default's time.

## Licence

`@mermaid-js/layout-tala` is not under Mermaid's MIT licence alone. It is a port of D2's TALA, which
Terrastruct Inc. releases under the Mozilla Public License 2.0, so the package is
`MPL-2.0 AND BSD-3-Clause AND MIT` (D797):

| Part | Licence |
| --- | --- |
| The files ported from TALA and from D2 | MPL-2.0, Copyright 2022 Terrastruct Inc. |
| The ports of Go's `math`, `math/rand` and sorts | BSD-3-Clause, Copyright The Go Authors; four `math` files also keep Sun's and Cephes' notices |
| Mermaid's own code: the adapter, the size cap, the plugin | MIT |

Every source file says in its header which licence covers it. The package ships a `LICENSE` file
with the MPL-2.0 text and a `NOTICE` file with the copyright lines, the notices and the BSD and
MIT texts. The MPL-2.0 is a file-level licence: it covers the TALA files and changes to them, not
the application that uses the package or the rest of Mermaid.

If you bundle the package into an application:

- **Ship `NOTICE`** with your application's third-party notices. The BSD-3-Clause licence of the
  Go ports asks that a binary form reproduces its copyright notice, conditions and disclaimer,
  and Sun's notice asks to be preserved; the minified code does not carry them, `NOTICE` does.
- **Tell your users where the source is.** The MPL-2.0 asks that whoever receives the minified
  code is told how to get its source (§3.2). The source of each published version is at its
  release tag:
  `https://github.com/mermaid-js/mermaid-v13/tree/@mermaid-js/layout-tala@<version>/packages/layout-tala`.
  The minified engine keeps one `/*!` comment that says so, and most bundlers keep such comments
  by default. If yours strips them (esbuild with `legalComments: 'none'`, for one), point to the
  source in your notices instead.

## Text output

Text output (`format: 'ascii'`) always lays out with `layered`, whatever layout is named, and
warns `ASCII_DROPPED` once (D179). TALA is not loaded.

## How it differs from D2

The engine and the choice among seeds match D2's TALA exactly: the port is checked against D2's
own results, coordinate for coordinate (`packages/conformance/src/tala/`). D2 also adjusts some
drawings after the layout for things only D2 has (`near` keys, D2's own label positions, step
shapes, D2's SVG exporter); Mermaid has none of them, so those steps are not ported. D785 lists
them.
