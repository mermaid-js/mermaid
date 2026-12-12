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
| **`redux-color`** *(default)* | Modern rounded geometry with categorical palette across nodes, actors, branches, and series. |
| **`redux-dark-color`** | Dark-mode counterpart of `redux-color`. |
| **`auto`** | Follows `prefers-color-scheme` (`redux-color` in light mode, `dark` in dark mode) via an embedded CSS `@media` block. |
| **`redux`** / **`redux-dark`** | Monochrome light and dark themes with `redux` geometry. |
| **`neo`** / **`neo-dark`** | Flat modern palette in light and dark variants. |
| **`default`** / **`dark`** | Classic Mermaid v11/v12 light and dark palettes. |
| **`neutral`** | Grayscale palette suited for print and documentation. |
| **`forest`** | Green-accented classic palette. |
| **`base`** | Neutral starting point for custom `themeVariables` palettes. |

Scope a theme to one diagram family under its config key (`mermaid.initialize({ theme: 'redux-color', er: { theme: 'neutral' } })`).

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

All built-in themes use one metric-compatible default font stack (`Arimo, Arial, "Liberation Sans", Helvetica, sans-serif`) so server renders match macOS, Windows, and Linux desktops without shipping font files.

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
