# JSON diagram

<!-- cspell:ignore todiagram startjson endjson rrggbb -->

Spec for a new diagram type, `json`, that draws a JSON document as boxes of rows joined by edges. It is modelled on PlantUML's JSON diagram (`@startjson`, <https://plantuml.com/json>) and on todiagram's look. The scope was settled with Knut on 2026-11-29. Decisions: D793 (the diagram type and its syntax), D794 (edge ports in the layout contract), D795 (theme variables) and D796 (collapse). All four were decided on 2026-11-29 (#1519); later decisions refine them.

The design review canvas is <https://claude.ai/artifact/N8ypj2xN8cErNkHuC9fWq6> (private; ask Knut for access). It has three boards: LR with the fruits sample, TB with the PlantUML person sample, and the anatomy with the theme variables.

v12 has no JSON diagram, so v12 is not an oracle here. Nothing in `packages/conformance` applies except the corpus runners, which read the fixtures like any other type's.

## Syntax

```
---
title: Fruits
---
json
direction LR
classDef hot fill:#fff5ad,stroke:#ca8a04
class fruits[1] hot
fruits[2].nutrients@{ view: collapsed }
{
  "fruits": [
    { "name": "Apple", "color": "#FF0000", "details": { "type": "Pome", "season": "Fall" } }
  ]
}
```

- **Header.** `json` or `json-beta`, alone on the first line after front matter and directives. Both mean the same. A document that starts with `{` and no header is not detected as a JSON diagram.
- **Body.** One JSON value, strict RFC 8259: an object, an array or a scalar. No comments, no trailing commas, no unquoted keys. A body that does not parse is an error diagnostic, `JSON_PARSE`, with the line and column of the first problem.
- **Statements.** `direction`, `classDef`, `class`, `style`, `<path>@{ view: collapsed }`, `accTitle`, `accDescr` and `%%` comments. They may stand before the body, after it, or both. The parser knows where the JSON value starts and ends, so the two never mix.
- **`direction`.** `TB`, `BT`, `LR` or `RL`, as in flowchart. The default is `LR`.
- **Duplicate keys.** Both rows are kept, in source order, with a warning, `JSON_DUPLICATE_KEY`. A path that names a duplicate key reaches the first.

### Paths

A path names a box or a row, written the way headers show it:

- `fruits` is the key `fruits` of the root object.
- `fruits[0].details` goes through an array index and a key.
- `["first name"]` or `address["zip code"]` is a key that is not an identifier (`[A-Za-z_$][A-Za-z0-9_$]*`), in double quotes with JSON string escapes.
- `$` is the root.

A path that names nothing is a warning, `JSON_PATH_UNKNOWN`, and the statement is ignored.

### Classes and styles

They work as in flowchart. `classDef name prop:value,…` defines a class, `class path[,path…] name` applies it, and `style path prop:value,…` styles one target. Properties go through core's style checks (`checkStyle` and `checkColor`); nothing is cast to a brand type.

- A path to an object or an array styles that **box**: its fill, its border and the header's bottom line.
- A path to a scalar, or to an empty `{}` or `[]`, styles that **row**.
- A class on a box does not reach the summary row in its parent. Use a second path for that.

PlantUML's `#highlight` and `<style>` block are not supported. Classes cover both.

## Model

- **Box.** Each object, and each array that does not fan out, is a box. It has a header and one row per key or index.
- **Header.** The key (`details`), `key[i]` for an array item (`fruits[0]`), or `index[i]` for an array inside an array. The root box's header is the front-matter `title`; without one the root has no header.
- **Row.** Two aligned columns: the key and the value. The key column is as wide as the box's longest key. Strings are drawn without their quotes. A value wider than `json.maxValueWidth` (default 300 px) wraps, and the row grows taller. A hex colour (`#rgb`, `#rrggbb`) gets a swatch before its text.
- **Summary row.** A non-empty object or array value is drawn as `{n keys}` or `[n items]`, with a port that an edge leaves from.
- **Empty values.** `{}` and `[]` are drawn inline as rows, `{ }` and `[ ]`, with no child box.
- **Fan-out.** An array whose items are all non-empty objects or arrays has no box of its own. Its summary row's port fans out straight to one box per item.
- **Other arrays.** An array of scalars, or of mixed items, gets its own box with `0`, `1`, … rows. A nested item is a summary row with a port.
- **Top-level scalar.** A one-row box with no key column.
- **Top-level array.** It has no parent row, so it never fans out: it is a box of index rows, and each nested item is a summary row with a port to its box, headed `$[0]`, `$[1]`, … (D848).

## Layout

The diagram's layout kind is `graph`, and its default engine is `layered`. Each box is a `LayoutNode`. Each parent-to-child link is a `LayoutEdge` whose `source` end carries a port (D794): the row's centre, on the side of the box that faces the child.

- In `LR` and `RL`, children stack in the order of their rows. Edges never cross.
- In `TB` and `BT`, a port leaves on the left or right, whichever faces its child. Rows further from the children reach children further out (D840): in `TB` the children to the left of the box read from the top row inwards and those to the right from the bottom row outwards, and `BT` is the mirror. Edges never cross. A box with one child uses the right side.
- An edge enters its child's header on the side that `direction` gives: the left side in `LR`, the top in `TB`.
- Edges are orthogonal (stepped) and have no arrowhead.

Another engine can be chosen with `layout:`. TALA maps ports onto its table-column ports (D794). `tree`, `compass` and ELK ignore ports, with one `LAYOUT_PORT_IGNORED` warning.

## Rendering

Everything goes through `SvgWriter`. One `<g>` per box. Each row is a `<g>` with a stable class (`json-row`, `json-key`, `json-value json-<type>`). Every box and every row, a summary row included, carries the path of its value in `data-id`; there is no `data-path` attribute, because `data-id` is already on core's SVG allow-list and a new attribute would cost core bytes. The edges are drawn under the boxes, one `path.json-edge` each in `g.json-edges`, and a row with a child box holds its port dot, `circle.json-port`.

- **Box.** The redux tokens: a 2 px border, the theme's radius, the drop shadow.
- **Port dot.** A circle of radius 4 filled as its box is (D845) with a 2 px ring in its box's border colour (the class stroke, if a class sets one).
- **Collapsed row.** Three dots instead of the port dot (D796).
- **Swatch.** A 12 px rounded square filled with the value, after `checkColor`. A value that fails the check is drawn as plain text with no swatch.

Colours come from the `json*` theme variables (D795). The diagram never checks a theme name or `look` (D152). Every shape is an outline (D302), so `look: handDrawn` sketches the boxes, header bands, separators, port dots and edges through `plugin-hand-drawn` (D842); text output drops highlights (D842).

## Collapse

`path@{ view: collapsed }` and `json.collapseDepth` fold a subtree (D796). A folded subtree is neither laid out nor drawn. Its summary row stays and shows the collapsed marker. `plugin-interactions` adds a toggle for viewers, as it does for folded blocks.

## Config

`json` section, from `packages/diagram-json/schema`:

| Key | Default | Meaning |
| --- | --- | --- |
| `maxValueWidth` | `300` | Width in px at which a value wraps. |
| `collapseDepth` | unset | Fold every box deeper than this depth. The root is depth 0. |
| `useMaxWidth` | `true` | As for other types. |

## Text output

Text output (`ascii`, #1532) draws boxes as frames with aligned rows; ports become cells on the side of the frame. On the grid `layered` ignores ports, so in LR and RL the text entry routes each edge from its row itself, a column per row in the gap between two ranks (`ascii/route.ts`). TB and BT keep `layered`'s routes from the middle of the frame and warn `ASCII_DROPPED` (feature `ports`). Highlights have no effect (D842).

## Embedding

Nothing new. A JSON diagram can be embedded in any host that embeds diagrams (D547–D552), like any other type.

## Tickets

One epic, with these tickets in order. Where two tickets have no arrow between them, they can run side by side.

1. **Package and detection.** `packages/diagram-json`, the manifest, the `json` and `json-beta` headers, an empty render. No other ticket starts before this one.
2. **Parser.** Strict JSON with positions, statements before and after the body, paths, `JSON_PARSE`, `JSON_DUPLICATE_KEY` and `JSON_PATH_UNKNOWN`. Grammar in `grammar/json.ebnf` and the generated syntax page. Before this ticket starts, check what `packages/shared/src/parser` already has for `classDef`, `class` and `style`, and use it rather than writing them again.
3. **Model.** Boxes, rows, fan-out, summary rows, paths, classes. Depends on 2.
4. **`LayoutEdge.ports` in core.** The contract, the facing side, port-aware crossing reduction in `layered`, and `LAYOUT_PORT_IGNORED` (D794). It needs no JSON code, so it can start alongside 2.
5. **Layout.** Measuring boxes and rows, wrapping, building the `LayoutGraph`. Depends on 3 and 4.
6. **Render and theme.** `SvgWriter` output, the `json*` variables and their values in every theme family, swatches and port dots (D795). Depends on 5.
7. **Collapse.** `@{ view: collapsed }`, `json.collapseDepth` and the `plugin-interactions` toggle (D796). Depends on 6.
8. **TALA ports.** The adapter maps ports onto table-column ports. Depends on 4, and on `feature/layout-tala` being merged.
9. **Docs.** The syntax page, a migration note (a new type, so nothing to migrate) and the dev explorer fixtures. Depends on 7.
10. **Text output.** Depends on 6.

**Fixtures.** `e2e/diagrams/json/` holds:

- `pr-check`: fruits LR and the PlantUML person sample in TB;
- `baseline`: each direction, classes, collapse and an array of scalars;
- `nightly-check`: large and deep documents.

## Open questions

- **Dark themes.** The value colours on the canvas are for light themes. `redux-dark`, `redux-dark-color` and `neo-dark` need their own values, checked for 4.5:1 contrast in a spec. Settled in ticket 6.
- **TALA table ports with uneven rows.** A row with a wrapped value is taller than the others. Ticket 8 checks whether TALA's table ports support rows of different heights, or assume equal ones.
