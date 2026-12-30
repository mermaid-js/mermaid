# @mermaid-js/shared

Code that Mermaid v13 diagram packages share, kept out of `@mermaid-js/core` so a page loads it only with a diagram that uses it. Core holds what the pipeline and the entry point need; a helper written for diagrams lives here, whether three types use it or all of them. There is no root entry: import a subpath.

| Subpath | Holds |
| --- | --- |
| `/parser/rule` | The lexer and parser base for diagrams ported from a v12 langium grammar |
| `/parser/state` | The lexer base for diagrams ported from a v12 jison lexer |
| `/parser/state-helpers` | Optional state-lexer helpers (`quotedEntities`, `KeepTextLexer`) kept out of `/parser/state` |
| `/parser/tree` | The lexer and parser base for the indentation-tree diagrams (mindmap, kanban) |
| `/parser/tree-facet` | Completion pieces for the same diagrams' `./language` entries |
| `/parser/line-tokens` | The token view of the parsers that read a statement per line (treeView, treemap), and how their errors quote a token |
| `/parser/table` | The rule-table lexer for diagrams that run a v12 jison lexer's rules as they are |
| `/parser/v12-text` | The text a v12 jison lexer saw, with each character's source range |
| `/parser/support` | The stop sentinel, the "got …" text of an unexpected token and the escaper of names in AST ids |
| `/parser/document` | `TokenParser`, document-wrapping, token-range, probe, mention-id and quoted-text helpers for non-flowchart parsers |
| `/parser/generic-types` | v12's `parseGenericTypes`, which class and ER diagrams run over a type's `~…~` generics |
| `/parser/fold` | The `@{ view: … }` data of a fold statement, which state and JSON diagrams read |
| `/parser/preamble` | The start of a hand-written parse: the preprocess result, its diagnostics and the editor's probe (JSON, ER, XY chart) |
| `/parser/drop` | Offset helpers both lexer families use |
| `/parser/common-values` | The values of `common.langium`'s strings, `title`, `accTitle` and `accDescr`, for the diagrams that do not load `/parser/rule` |
| `/parser/display-text` | A source range's text with its `#name;` codes as characters and a typed `&name;` as written, as v12 drew it, for event modeling, wardley and railroad's tokens |
| `/parser/seen-tokens` | The token list of a langium-family diagram's lexer as v12's lexer saw it, for the language service and lexer-parity specs |
| `/parser/facet` | Completion and hover helpers for a diagram's `./language` entry |
| `/parser/flow` | The lexer, parser and model builder base flowchart shares with the diagrams whose grammar was cut from its own (agentflow) |
| `/parser/flow-facet` | Completion and hover for the same diagrams' `./language` entries |
| `/shapes/kit` | Shape types, paddings, sizers and path builders, the person figure's proportions, and `towardCentre` (where the line from an end to a node's centre meets its outline) |
| `/shapes/basic` | The node shapes several diagrams draw, one export per shape: the bracket-syntax shapes, the lined document and the collapsed-group card |
| `/shapes/extended` | The node shapes only flowchart draws |
| `/shapes/outline` | v12's cloud outline as elliptical arcs, the box an outline covers and its points, for mindmap and flowchart |
| `/svg/document` | The SVG root, title and description, the front-matter title over the drawing (`placeTitle`, `titledViewBox`), class lists, palette slots, the style cache, the clickable cursor (`clickCursor`) and the edge animation (`animateEdge`) every renderer uses |
| `/svg/route` | Edge paths for graph diagrams |
| `/svg/arrowheads` | Arrowhead markers and the trim they need |
| `/svg/graph` | The edge label drawn as a tag (a rounded, bordered box sized by `labelPatch`) and the text style a label is measured with |
| `/svg/icons` | D297 icon reference normalisation (`normalizeIconName`) and missing-icon warning emission (`warnIconsNotRendered`), for kanban, mindmap and treeView |
| `/svg/node-paint` | The node paint flowchart and agentflow draw vertices and edges with, and the plain stroke an inner line takes under a gradient |
| `/svg/unknown-icon` | v12's unknown-icon glyph (`unknownIcon`, `scaledUnknownIcon`), the blue `?` square architecture, kanban and treeView draw for an icon that cannot be drawn |
| `/text/ellipsis` | `truncateLineWithEllipsis`: cutting a measured line of runs to fit a width with a trailing `…` (architecture text icons, packet field labels) |
| `/text/plain` | `isPlainRun` and `plainLabelText`: whether a measured label is unstyled, unlinked text that a renderer may write as one bare `<text>` (gantt, kanban, quadrant, sankey, wardley, XY chart) |
| `/theme/tint` | `slotTint` and `slotOutline`: the theme rules of a palette slot drawn as a pale fill behind a strong outline (D909), for the tables of kanban, mindmap, timeline, gitgraph, packet, treemap and event modeling |
| `/config/group-title-position` | `groupTitlePositions`: where a group's title sits (a position, or the ladder mark for `auto`), from the group's own value, `<type>.groupTitlePosition` and the top-level `groupTitlePosition` (D899), for flowchart, class, ER, state and agentflow |
| `/config/readers` | Readers for config numbers, lengths and `useMaxWidth` |
| `/config/authored` | `authoredColours`: the theme colours an author wrote, told apart from the theme's own (venn's slots, timeline's ignored `cScale` warning) |
| `/testing/layout-invariants` | What the diagrams' layout invariant checks share: the non-finite walk, box containment and overlap, `near`, the tolerance and the way a box is printed. Workspace-only: specs import it, the build and the tarball leave it out |
| `/testing/test-context` | The config, theme and render context a diagram's tests render with, as the pipeline builds them. Workspace-only |
| `/testing/render-harness` | `createRenderHarness(plugin, spec)`: a source or a model through the plugin's parse, layout and render, for a package's `render<Type>ForTest`. Workspace-only |
| `/random` | `seededRandom`, the seeded generator (mulberry32) code uses in place of `Math.random` |
| `/layout` | Spacing, group padding and bounds helpers for graph layouts |
| `/layout/grown` | `grownBox`: the size a node is drawn at in a layout box larger than it was measured (TALA grows a node for its edges, D785), and where its content sits in it |
| `/layout/symbol-end` | `endOnOutline`: an edge end on the side of a grown box taken to the outline of a node drawn at a fixed size (a use case actor), D785 |
| `/layout/pin` | `pinFor` and `layoutNode`: an author's pin (`x`, `y`) as `LayoutNode.pin` (D784) and the shared graph-node builder |
| `/layout/points-box` | `pointsBox`: bounding rectangle of a point list (C4, event modeling) |
| `/layout/segment-clip` | Liang–Barsky clipping of a segment against a box, for layouts and layout checks that ask whether a line runs through a shape or a label (C4, event modeling, timeline, usecase) |
| `/ascii` | Line, label, frame and title drawing and the shapes' text forms for ASCII output |
| `/ascii/outline` | Walk an ordered tree and carry the ancestor branches needed to draw each outline row |
| `/ascii/chart` | Chart grids, scaled bars and measured labels with series colours and emphasis |
| `/ascii/embed` | Draw embedded text and folded cards, carrying child styles into the parent's cells |
| `/ascii/labels` | Draw measured label runs with cell ownership, validated author colours and warnings for lost formatting |
| `/ascii/sequence` | Horizontal and vertical runs, arrowheads and lifeline gaps for sequence diagrams |
| `/ascii/styles` | Map checked styles and measured emphasis to label, border and connector cells |
| `/ascii/style-sources` | Trace an unrepresented style property through class definitions, assignments and inline declarations to its AST IDs |
| `/ascii/styled-graph` | Styled graph labels and frames, and source IDs for partially represented node styles |

A subpath is one file or one family that always loads together: a barrel over files with different users would make every importer load all of them, because the bundler splits per file.

`@mermaid-js/core` and `mermaid` never import this package. It has no runtime dependencies; core is a peer.

You don't use this package directly. Install [`mermaid`](https://www.npmjs.com/package/mermaid).
