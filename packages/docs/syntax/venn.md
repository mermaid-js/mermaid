---
description: 'Show relationships between sets with overlapping circles, labels, sizes, text nodes, and styling.'
---

# Venn diagrams (v11.12.3+)

Venn diagrams show relationships between sets using overlapping circles.

## Syntax

- Start with `venn` (available from v13; earlier versions require `venn-beta`, which still works as an alias).
- Use `set` for a single set name.
- Use `union` for an overlap of two or more set names.
- Identifiers in `union` must be defined by earlier `set` lines.
- Set identifiers can be bare words (`A`, `Set_1`) or quoted strings (`"Foo Bar"`).

```mermaid-example
venn
  title "Team overlap"
  set Frontend
  set Backend
  union Frontend,Backend["APIs"]
```

Use `<br>` to split a title across lines, as in `title Team overlap<br>by quarter`.
A title of several lines grows upward: its last line stays where a one-line title sits.

### Labels

Use bracket syntax `["..."]` to set a display label while keeping the identifier short:

```mermaid-example
venn
  set A["Alpha"]
  set B["Beta"]
  union A,B["AB"]
```

### Higher-arity unions

`union` accepts three or more set names. The diagram renders the implied
pairwise overlaps automatically, so the label on the higher-arity union has a
visible region to sit in:

```mermaid-example
venn
  set Desirable
  set Feasible
  set Viable
  union Desirable,Feasible,Viable["Innovation"]
```

### Sizes

Use `:N` suffix to set the size of a set or union:

```mermaid-example
venn
  set A["Alpha"]:20
  set B["Beta"]:12
  union A,B["AB"]:3
```

### Text nodes

- Use `text` to place labels inside a set or union.
- Indented `text` lines attach to the most recent `set` or `union`.
- Use bracket syntax `["..."]` to set a display label for text nodes.

```mermaid-example
venn
  set A["Frontend"]
    text A1["React"]
    text A2["Design Systems"]
  set B["Backend"]
    text B1["API"]
  union A,B["Shared"]
    text AB1["OpenAPI"]
```

### Styling

Use `style` statements to apply visual styles to sets, unions, and text nodes:

- `fill`: change the fill color
- `color`: change the text color
- `stroke`: change the stroke color
- `stroke-width`: change the stroke width
- `fill-opacity`: change the fill opacity

Separate several properties with commas.

```mermaid-example
venn
  set A["Alpha"]:20
    text A1["React"]
    text A2["Design Systems"]
  set B["Beta"]:12
  union A,B["AB"]:3
  style A fill:#ff6b6b, fill-opacity:1, color:#222
  style A,B fill:#ffd166, color:#222
  style A1 color:#5c0000
  style A2 color:#222
```

Styled colours stay the same in every theme, but areas without a `fill` take their colour from the theme, and sets are drawn with a low fill opacity by default. A text colour set on its own can therefore be readable in a light theme and invisible in a dark one. To keep a label readable in every theme, give the set or union it sits on a solid `fill` (and `fill-opacity:1` for a set), and set a text `color` that contrasts with that fill. Text nodes don't take the `color` of their set, so style each one you want to change.
