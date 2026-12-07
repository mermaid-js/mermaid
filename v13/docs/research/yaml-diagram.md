# YAML diagram

Spec for `yaml`, a second syntax of the [JSON diagram](json-diagram.md). It reads a YAML document and draws it exactly as the JSON diagram draws the same data. The scope was settled with Knut on 2026-12-03.

- **Feature issue:** mermaid-js/mermaid#8979.
- **Execution spec:** mermaid-js/mermaid-v13#1626, with the tickets mermaid-js/mermaid-v13#1627–#1634.
- **Decisions:** D868 (a second type of the JSON diagram), D869 (the YAML body) and D870 (anchors, aliases and duplicate keys).
- **Inherited:** everything the JSON diagram decided (D793–D796 and their refinements) holds unless this page says otherwise.

v12 has no YAML diagram, so v12 is not an oracle here. Core's `parseYaml` uses js-yaml as its oracle where the two overlap.

## Syntax

```
yaml
direction LR
classDef hot fill:#fff5ad,stroke:#ca8a04
class .services.web hot
---
services:
  web:
    image: nginx
    ports: [80, 443]
  db: &db
    image: postgres
  replica: *db
```

- **Header.** `yaml` or `yaml-beta`, alone on the first line after front matter and directives. Both mean the same. A YAML document with no header is not detected.
- **Statements.** The JSON diagram's statements, one per line, written **before** the body:
  - `direction` (including `TD`, D846);
  - `classDef`, `class` and `style`;
  - `<path>@{ view: collapsed | expanded }`;
  - `accTitle` and `accDescr`;
  - `%%` comments.

  YAML has no closing bracket, so nothing can follow the body (D869).
- **Body.** It starts at the first line that is not a statement, or on the line after a `---` line, and runs to the end of the text. Its indentation is measured from its first line, so a diagram indented inside Markdown works. In the body, `#` starts a comment and `%%` is ordinary text.
- **What the body may hold.** The subset that core's `parseYaml` reads:
  - block and flow mappings and sequences;
  - plain, single-quoted and double-quoted scalars;
  - literal (`|`) and folded (`>`) block scalars;
  - comments.

  Anchors and aliases are added by D870.
- **Not supported.** Tags (`!`), a second document, and complex (`?`) keys. Each is an error diagnostic at its line and column. Merge keys are not special: `<<` is an ordinary key.
- **Duplicate keys.** Both rows are kept, as in JSON, with the warning `JSON_DUPLICATE_KEY`. A path that names a duplicate key reaches the first one.

Paths are the JSON diagram's: `.key`, `[i]`, `["key"]` and `$`. Every key in the YAML read is a string (js-yaml's JSON schema), so the key `1:` is reached by `["1"]`.

## Model

The model, the layout, the renderer and the text output are the JSON diagram's (D868). The YAML reader builds the same model that the JSON parser builds:

| YAML | Model |
| --- | --- |
| mapping, block or flow | object; members in source order, duplicates kept |
| sequence, block or flow | array |
| `null`, `~`, an empty value | null |
| `true`, `false` | boolean |
| an integer or float, in any form js-yaml's JSON schema reads | number, drawn as written (`1.0`, `0x1F`, `.inf`) |
| any other scalar | string |
| literal block `\|` | string with its line breaks; each line is drawn on its own line, and `json.maxValueWidth` wraps on top |
| folded block `>` | string as YAML folds it |
| alias `*name` | alias row (see below) |

A YAML document and the same data written as JSON render to identical SVG. A parity spec checks this over pairs of fixtures.

## Anchors and aliases

D870 adds anchors and aliases:

- An anchor (`&name`) marks a node.
- An alias (`*name`) is drawn as a row whose value is `*name`. Its port starts a **dashed** edge, `path.json-edge.json-alias`, which ends at the anchored node's box. That box is drawn once.
- An alias to an ancestor draws a back edge.
- An anchor on a scalar has no box. Its alias row shows the scalar's value next to the `*name` marker and draws no edge.
- Paths do not follow aliases: the alias row's path names the row.
- Folding hides alias edges that lead into a folded subtree.

Core reads anchors only when the YAML diagram asks for them, through a `parseYaml` tree-mode option. Front matter and shape data keep rejecting `!`, `&` and `*`.

## Config and theme

There are no new keys. The `json` config section (`maxValueWidth`, `collapseDepth`, `useMaxWidth`) and the `json*` theme variables apply to both syntaxes (D868). Any new value, for example for the alias edge, is escalated before it is added.

## Text output

The JSON diagram's text output applies unchanged. If the text router cannot draw alias edges, they are dropped with one `ASCII_DROPPED` warning (feature `aliases`).

## Editor

`grammar/` gets a `yaml` grammar: the statements followed by a YAML body, with generated Monarch and TextMate files. The `./language` facet gives highlighting, path completions and hover for `yaml`, as it does for `json`. It uses `parseYaml`'s tree mode, which recovers after errors.

## Tickets

The execution spec, mermaid-js/mermaid-v13#1626, holds the tickets with their acceptance criteria, native blocking links and `model:` labels:

| # | Ticket | Blocked by |
| --- | --- | --- |
| Y1 (#1627) | Tracer: detection, reader, nested data drawn as JSON | – |
| Y2 (#1628) | Statements before the body | Y1 |
| Y3 (#1629) | Block scalars, numbers as written | Y1 |
| Y4 (#1630) | Duplicate keys, core option | Y1 |
| Y5 (#1631) | Anchors and aliases in core | – |
| Y6 (#1632) | Alias edges | Y1, Y5 |
| Y7 (#1633) | Editor support | Y2 |
| Y8 (#1634) | Fold toggle edits YAML source | Y2 |

**Fixtures** go in `e2e/diagrams/yaml/`:

- `pr-check`: the services sample above, and one TB document;
- `baseline`: multi-line rows, unless an existing fixture shows them;
- `nightly-check`: aliases with a cycle and a fold.

## Open questions

- **Size.** Y4 and Y5 grow core's `parseYaml`, which is in the core closure. Each ticket measures the growth and brings any raise to the maintainer.
- **Alias edge styling.** Y6 checks whether a dash pattern alone is enough, or whether the edge needs its own theme variable. A new variable is escalated.
