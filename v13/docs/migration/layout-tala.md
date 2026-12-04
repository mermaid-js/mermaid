## The TALA layout

`layout: tala` is new in v13: a port of D2's TALA layout engine, in the optional package
`@mermaid-js/layout-tala` (D783). v12 has no such layout, so nothing changes for a v12 diagram;
an author opts in. See [layout-tala.md](./layout-tala.md).

- **Registering.** `mermaid.registerLayoutLoaders(talaLayouts)` with the package's default
  export, as for `@mermaid-js/layout-elk`. Without it `layout: tala` draws with `layered` and
  warns `LAYOUT_UNKNOWN`.
- **Config.** `tala.seeds`, a list of 1 to 16 integers, default `[1, 2, 3]`.
- **Pins.** `A@{ x: 40, y: 120 }` in a flowchart or agentflow node, and `tala.pins` in the config
  of any graph diagram except C4 (beta), pin a node's top-left corner (D784). v12's flowchart
  ignored `x` and `y` in shape data; v12's agentflow kept them as metadata, and v13 still keeps
  them in the semantic model. v13 now reads them as a pin, and a node with an `x` or `y` that is
  not a whole number, or with only one of them, warns `PIN_INVALID`. Layouts other than `tala`
  ignore pins and warn `LAYOUT_PIN_IGNORED`. A pin inside a subgraph is relative to the
  subgraph, as in D2 (D791).
- **Fallback.** When TALA cannot lay a diagram out, `layered` draws it and the render warns
  `TALA_WORK_LIMIT`, `TALA_FAILED` or `TALA_INPUT`, and `LAYOUT_PIN_IGNORED` too when the diagram
  has pins. A diagram of more than 200 nodes and subgraphs together, or of more than 200 edges, is
  not given to TALA: it warns `TALA_INPUT` (D790). Alongside that input cap, a render shares one
  deterministic 200,000,000-unit work budget across all seeds and guards; a diagram that exhausts
  it aborts immediately and warns `TALA_WORK_LIMIT` (D851). Text output keeps `layered` (D179).
- **Grown nodes.** A flowchart node that its layout grows for room for its edges is drawn at the
  grown size (D785). Only TALA grows nodes today; `layered` and ELK draw as before.
- **Not published yet.** The package ships once its licence is settled (D783).
