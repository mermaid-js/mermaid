---
title: Command Line (CLI)
description: 'Render Mermaid diagrams to SVG or ASCII/Unicode text with the built-in mermaid CLI, generate font metric tables, or export PNG/PDF with mmdc.'
outline: 'deep'
---

# Command Line (`mermaid` & `mmdc`)

- **`npx mermaid render`** *(built into `mermaid`, zero dependencies)* — Fast SVG and ASCII/Unicode terminal output.
- **[`@mermaid-js/mermaid-cli`](https://github.com/mermaid-js/mermaid-cli) (`mmdc`)** — Headless-browser PNG and PDF rasterization.

## `mermaid render`

```bash
# Unicode box-drawing or pure 7-bit ASCII in the terminal:
npx mermaid render flow.mmd --format ascii
npx mermaid render flow.mmd --format ascii --charset ascii --width auto

# Deterministic SVG from file or stdin:
npx mermaid render flow.mmd --format svg > flow.svg
printf 'flowchart LR\n  A --> B\n' | npx mermaid render --format ascii
```

| Flag | Values | Description |
| :--- | :--- | :--- |
| `--format` | `ascii` \| `svg` *(required)* | Output format (`stdout`). |
| `--charset` | `unicode` \| `ascii` | Box-drawing Unicode *(default)* or 7-bit ASCII. |
| `--width` | `<N>` \| `auto` | Target column width (`auto` uses terminal width). |
| `--plugin` | `<package>` *(repeatable)* | Register an installed diagram or `@mermaid-js/plugin-*` package. |
| `--autoload` | boolean | Auto-register all plugins and layout packages (`@mermaid-js/layout-*`) in `package.json` (requires `@mermaid-js/plugin-autoload`). |
| `--warnings` | boolean | Print non-fatal warnings to `stderr`. |

**Exit codes:** `0` success · `1` syntax/limit/flag error · `2` diagram type does not support `--format ascii`.

## `mermaid font-table`

Generate a JSON metric table from a `.ttf`, `.otf`, or `.woff2` font for server-side `fontTables` (see **[Themes & Fonts](./theming.md#fonts)**):

```bash
npx mermaid font-table ./Inter-Regular.woff2 --bold ./Inter-Bold.woff2 --family "Inter" -o ./inter.json
```

Use `--weight 400,700` for variable fonts and `--ranges latin-ext,greek,cyrillic` for extra Unicode blocks.
