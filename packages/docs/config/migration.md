---
title: Migrating from v12 to v13
description: 'Checklist of breaking changes and changed defaults between Mermaid v12 and v13: public API, labels, plugins, securityLevel, errors, limits, and themes.'
outline: 'deep'
---

# Migrating from v12 to v13

Top-level `initialize()`, `render()`, `run()`, `parse()`, and v12 diagram syntax carry over. Check the differences below when upgrading.

## Public API {#public-api}

- **`mermaid.mermaidAPI` removed:** Call `initialize`, `render`, `parse`, and `setParseErrorHandler` directly on `mermaid`.
- **ESM & Node `>= 20`:** Native ESM (`"type": "module"`), Node `>= 20` (`>= 20.19` for `plugin-autoload` and `language-server`), ES2022+ browsers.
- **CDN filenames:** Use `dist/mermaid.min.js` or `dist/mermaid.esm.min.mjs` (keep `dist/chunks/` alongside when self-hosting, or set `data-cdn-base` on `<script>`). `mermaid.core.mjs` / `mermaid.esm.mjs` are removed.
- **`render()` output and the DOM:** `render(id)` still sets the root `<svg id>`, and `renderSync(text, { id })` does the same; without an id the root has none. The id also prefixes the other ids the output writes, and an embedded diagram's nested `<svg>` never gets one. The `container` argument is accepted and ignored. `render()` never draws the error image into the page: it only throws, and only `run()` and `mount()` put the error image in the failing element.
- **CDN plugins:** A plugin's script tag registers it through `globalThis.mermaidPlugins`; load it before or after `mermaid.min.js`.
- **Packages:** `@mermaid-js/mermaid-zenuml` is replaced by the built-in `@mermaid-js/diagram-zenuml`. The tiny build and the full non-lazy IIFE build are gone.
- **Call `bindFunctions?.(el)` (or `mermaid.mount`):** Required after setting `el.innerHTML = svg` when interaction or HTML-label plugins are registered.
- **Custom plugins & parser:** v12 JISON/D3 external diagrams and `@mermaid-js/parser` are replaced by v13 DOM-free plugins and `@mermaid-js/language-service`.

## Labels and Text {#labels-and-text}

- **SVG `<text>` by default:** `<b>`, `<i>`, `<u>`, `<s>`, `<sub>`, `<sup>`, `<br>`, inline links, and configurable native `<img>` tags are rendered directly to SVG without DOMPurify — see **[Common Label Handling](../intro/common-label-handling.md)**. Other raw HTML tags (such as `<table>` or `<div>`) render literally as text.
- **Full HTML labels (breaking change for HTML tables/divs):** `@mermaid-js/plugin-html-labels` (and DOMPurify) is no longer in the default `mermaid` package. Install it and register `htmlLabels` (or switch to `@mermaid-js/mermaid-max`), and run `bindFunctions?.(el)` (or `mount` / `run`). HTML labels are browser-only and unsupported in server rendering.
- **Markdown labels:** Markdown is read only in a quoted markdown string (`` A["`**bold**`"] ``), the same in every diagram type. Class, state, requirement, mindmap, ER, kanban and architecture labels that v12 read as Markdown without backticks are now plain text, with a `MARKDOWN_NOT_READ` warning. Set `markdownAlwaysOn: true` to read every label as Markdown.

## Optional Plugins & Layouts {#plugins}

| v12 Feature | v13 Package & Registration |
| :--- | :--- |
| `layout: 'elk'` *(without the package, `elk` falls back to the built-in `'layered'` layout with an `ELK_NOT_INSTALLED` warning)* | `@mermaid-js/layout-elk` → `mermaid.registerPlugins([elkLayouts])` *(or `registerLayoutLoaders(elkLayouts)`)* |
| `layout: 'tidy-tree'` | `@mermaid-js/layout-tidy-tree` → `mermaid.registerPlugins([tidyTreeLayouts])` *(or `registerLayoutLoaders(tidyTreeLayouts)`)* |
| `click A callback` / actor menus | `@mermaid-js/plugin-interactions` → `mermaid.registerPlugins([interactions])` + `securityLevel: 'loose'` |
| `fa:fa-car` & icon shapes | `@mermaid-js/plugin-icons` → `mermaid.registerPlugins([icons])` + `registerIconPacks([...])` *(page Font Awesome CSS no longer applies)* |
| `` `$$…$$` `` math | `@mermaid-js/plugin-math` → `mermaid.registerPlugins([math])` *(SVG paths, no KaTeX CSS)* |
| `handDrawn: true` / `look: 'handDrawn'` | `@mermaid-js/plugin-hand-drawn` → `mermaid.registerPlugins([handDrawn])` |
| `htmlLabels: true` | `@mermaid-js/plugin-html-labels` → `mermaid.registerPlugins([htmlLabels])` |

`mermaid.registerPlugins([...])` accepts diagrams, extensions, and layout loader arrays together. `registerExternalDiagrams([...])` keeps its v12 diagrams-only contract and throws a `TypeError` if passed an extension or layout.

For drop-in v12 feature parity without registering each plugin individually, install **`@mermaid-js/mermaid-max`** — it pre-registers all browser-compatible first-party plugins (`math`, `htmlLabels`, `handDrawn`, `icons`, `interactions`) and layouts (`elk`, `grid`, `tidy-tree`). See **[Packages & Bundles](./packages.md)**, **[Plugins & Layouts](./plugins.md)**, or generate setup code with the **[Interactive Builder](./usage.md#install)**.

## `securityLevel` {#securitylevel}

- **`'strict'` *(default)*:** Allows `http:`, `https:`, `mailto:`, and relative links; blocks JS callbacks.
- **`'stricter'` *(new)*:** Relative links only (`/docs`, `#id`).
- **`'loose'`:** Enables JS click callbacks when `@mermaid-js/plugin-interactions` is registered.
- **`'sandbox'`, `'antiscript'`, `dompurifyConfig`, `themeCSS`:** Legacy levels map to `'strict'` with a warning; `dompurifyConfig` and `themeCSS` are removed.

## Limits & Errors {#limits}

- **Structured `MermaidError`:** Failed renders throw `MermaidError { code, message, line, column }` instead of JISON `err.hash`. Warnings return in `result.warnings` instead of `console`.
- **Resource `limits`:** Bounds input size (`maxSourceLength`, v12's `maxTextSize`), edges (`maxEdges`), nodes (`maxNodes`), depth (`maxDepth`), output size (`maxOutputLength`), and layout work (`maxLayoutWork`); exceeding one rejects with `code: 'LIMIT'`. Configure via `mermaid.initialize({ limits })`.

## Changed Defaults {#changed-defaults}

- **`flowchart.curve`:** Default changes from `basis` to `rounded` (straight segments with rounded corners). Set `curve: basis` to keep v12's S-curves.
- **`maxEdges`:** Default rises from 500 to 5,000.

## Themes, Rasterizers & Fonts {#themes-css-and-fonts}

- **Default theme & geometry:** Default theme is `'redux-color'` (set `theme: 'default'` for classic v12 colors, or `theme: 'auto'` for `prefers-color-scheme`). `look` is ignored with a `LOOK_REMOVED` warning — neo and classic geometry come from the chosen theme. `look: handDrawn` needs `@mermaid-js/plugin-hand-drawn`.
- **CSS targeting the SVG:** Rules that target element ids, `<marker>`, `.label-container`, or the `<style>` element inside the SVG must move to the kept class names and `--mermaid-*` CSS variables.
- **Server SVG rasterizers (`sharp`, `resvg`, Inkscape):** Pass `output: { cssVariables: false }` to emit static hex/RGB colors instead of CSS Color 5 expressions.
- **Fonts:** All themes default to `Arimo, Arial, "Liberation Sans", Helvetica, sans-serif`. For server-side `Trebuchet MS`, `Verdana`, or `Recursive Variable`, import metric tables from `mermaid/fonts/*.json` (see **[Themes & Fonts](./theming.md#fonts)**).
