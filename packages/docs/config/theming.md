---
title: Themes & Fonts
description: 'Built-in Mermaid themes (including auto light/dark), zero-rerender --mermaid-* CSS custom properties, themeVariables, and custom font metric tables.'
outline: 'deep'
---

# Themes & Fonts

## Built-In Themes

Set `theme` site-wide in `mermaid.initialize({ theme })` or per diagram in YAML frontmatter:

| Theme | Description |
| :--- | :--- |
| **`default`** *(default)* / **`dark`** | The Mermaid 13 look: `redux-color` geometry with indigo nodes and navy text, and its dark counterpart on a navy page. |
| **`auto`** | Follows `prefers-color-scheme` (`default` in light mode, `dark` in dark mode) via an embedded CSS `@media` block. |
| **`redux-color`** / **`redux-dark-color`** | Rounded geometry with a categorical palette across nodes, actors, branches, and series. `default` is built on it. |
| **`redux`** / **`redux-dark`** | Monochrome light and dark themes with `redux` geometry. |
| **`neo`** / **`neo-dark`** | Flat modern palette in light and dark variants. |
| **`classic`** / **`classic-dark`** | The themes Mermaid v12 called `default` and `dark`, unchanged. |
| **`neutral`** | Grayscale palette suited for print and documentation. |
| **`forest`** | Green-accented classic palette. |
| **`base`** | Neutral starting point for custom `themeVariables` palettes. |

### Per-diagram defaults

Every diagram type draws in the `default` theme when none is set. The most specific setting wins, highest priority first:

1. The diagram's own frontmatter (or a legacy `%%{init}%%` directive).
2. What you passed to `mermaid.initialize()`.
3. The default, `theme: 'default'`.

`layout` is decided the same way; its default is the built-in `layered` engine (see **[Plugins & Layouts](./plugins.md#layouts)**).

Within the first two you can scope a theme to one diagram type under its **config key**, which is not always the keyword the diagram starts with (`class` for `classDiagram`, `er` for `erDiagram`, `state` for `stateDiagram`). The scoped value wins over the global one:

```js
mermaid.initialize({
  theme: 'default', // everything is default…
  er: { theme: 'neutral' }, // …except ER diagrams
});
```

### Going back to the v12 appearance

In Mermaid v12, `default` and `dark` named other themes. To draw a diagram the way v12 did, set `theme: 'classic'` (v12's `default`) or `theme: 'classic-dark'` (v12's `dark`) in its frontmatter or in `mermaid.initialize()`.

---

## Live CSS Custom Properties (`--mermaid-*`)

Rendered SVGs reference `--mermaid-*` CSS custom properties with fallback values, so switching a host page's CSS variables re-colors already-mounted diagrams immediately **without re-running `mermaid.render()`**:

```css
.diagram-container {
  --mermaid-mainBkg: #eef2ff;
  --mermaid-nodeBorder: #4f46e5;
  --mermaid-nodeTextColor: #1e1b4b;
  --mermaid-lineColor: #6366f1;
}
```

*(When exporting SVGs for non-browser rasterizers like `sharp`/`librsvg`, `resvg`, or Inkscape that lack CSS Color 5 support, pass `output: { cssVariables: false }` to `mermaid.initialize()` to emit static hex/RGB values.)*

---

## Customizing `themeVariables`

Override palette variables in `mermaid.initialize()` or diagram frontmatter (use hex colors like `#4f46e5` so derived border/text contrast colors compute cleanly):

```mermaid-example
---
config:
  theme: base
  themeVariables:
    primaryColor: '#eef2ff'
    primaryTextColor: '#1e1b4b'
    primaryBorderColor: '#4f46e5'
    lineColor: '#6366f1'
    secondaryColor: '#e0e7ff'
---
flowchart LR
    Design --> Build --> Ship
```

See `themeVariables` in **[Configuration Reference](./schema-docs/config.md)** for the full list of global and per-diagram variables.

---

## Fonts & Server Text Measurement {#fonts}

Every built-in theme except the four `redux` themes uses one metric-compatible default font stack (`Arimo, Arial, "Liberation Sans", Helvetica, sans-serif`) so server renders match macOS, Windows, and Linux desktops without shipping font files. The `redux`, `redux-color`, `redux-dark` and `redux-dark-color` themes put Recursive first (`"Recursive Variable", Recursive, Arimo, Arial, "Liberation Sans", Helvetica, sans-serif`); the page loads that font. A redux theme rendered on a server without the `mermaid/fonts/recursive.json` table is measured as Arimo, and Recursive is 4 to 25% wider, so its text overflows where Recursive is loaded.

- **Browsers:** Custom `fontFamily` is measured directly via the browser canvas (`mermaid.mount()` automatically re-measures when `document.fonts.ready` resolves).
- **Node.js / `deterministic: true`:** Core ships metric tables for the default sans stack and `Courier New`. For `Trebuchet MS`, `Verdana`, or `Recursive Variable`, pass the opt-in tables under `mermaid/fonts/*.json`:

```js
import mermaid from 'mermaid';
import recursive from 'mermaid/fonts/recursive.json' with { type: 'json' };

mermaid.initialize({
  fontFamily: '"Recursive Variable", arial, sans-serif',
  fontTables: [recursive],
});
```

For any other `.ttf`, `.otf`, or `.woff2` font, generate a table once with `npx mermaid font-table ./MyFont.woff2 -o ./my-font.json` (see **[CLI](./mermaidCLI.md)**).

See **[Fonts](./fonts.md)** for the full guide: how text is measured, web fonts, CJK and emoji, and what to do when labels overflow their shapes.
