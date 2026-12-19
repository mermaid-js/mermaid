---
description: 'Draw reporting hierarchies with staff and advisory relationships.'
---

# Organization Chart Diagram (v13+)

```warning
Organization charts are in beta. Their syntax may change before it is declared stable.
```

Start with `orgchart` (`orgchart-beta` also works). Indentation connects each node to the nearest
preceding node at a smaller indentation. There must be exactly one root.

```mermaid-example
orgchart
title Company structure
accTitle: Organization chart
accDescr: Finance supports the CEO; Engineering and Sales report to the CEO.
  ceo[CEO] "Anna"
    staff Finance "Bob"
    staff Human Resources
    Engineering
      Platform
      Product
    Sales
```

A node has a primary label and an optional quoted secondary label. Use `id[Primary label]` for
an explicit unique id. Primary labels can also be quoted, including `"staff"` when that word is
the label. Tabs count as four indentation columns. Blank lines and `%%` comments are ignored.

Lines beginning with `title `, `accTitle:`, `accDescr:` or `accDescr {` are metadata, even
when indented. Quote labels that begin with these prefixes, for example `"title Officer" "Bob"`.
These words elsewhere in a label are ordinary text, as in `Chief title Officer`.

Prefix a node with `staff` to attach it beside its manager's reporting stem. Staff nodes cannot
have reports or staff of their own. Reporting nodes at the same depth share a horizontal level;
staff alternate left and right in source order.

Use `title` for a visible title, `accTitle:` for an accessible title, and `accDescr:` or
`accDescr { ... }` for an accessible description. Front matter may also provide a `title`.
The SVG does not provide keyboard navigation of the hierarchy. For large charts, provide an
equivalent text outline and check the result with your intended assistive technology.

The diagram supports SVG and text output and uses Mermaid's themes. In v13, the optional
hand-drawn plugin provides the hand-drawn look. Set `orgchart.useMaxWidth: false` in config to
use the chart's natural dimensions instead of fitting its container.

Text output uses boxes and orthogonal connectors, with reporting nodes below their manager
and staff beside the manager's stem, as in SVG. Secondary labels occupy a separate line.
The default character set uses Unicode box drawing; set `ascii.charset: ascii` for plain
ASCII or `ascii.padding: roomy` for more space. Wide charts are not cropped or folded.

Labels follow Mermaid's shared label rules: use a quoted markdown string (for example
`` "`**Lead**`" ``), or set `markdownAlwaysOn: true` to read plain labels as Markdown.
`<br>` and supported formatting tags work in labels. All nodes share a box size determined by
the largest label.
Images, multiple managers, cross-links and alternate layouts are not supported.
