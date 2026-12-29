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
- **CDN filenames:** v12's file names are kept: `dist/mermaid.esm.min.mjs` and `dist/mermaid.esm.mjs` (ES modules that load diagram chunks on demand), `dist/mermaid.min.js` and `dist/mermaid.js` (classic single-file scripts), and `dist/mermaid.core.mjs` (for bundlers). When self-hosting, keep `dist/chunks/` beside the ES module entry: chunks always load from the folder the entry was loaded from. See **[Packages & Bundles](./packages.md#cdn-entry-points)**.
- **`startOnLoad` on npm:** Imported from npm, `mermaid` no longer renders `.mermaid` elements on page load. Call `mermaid.run()` or `mermaid.initialize({ startOnLoad: true })`. The CDN builds still render on load.
- **`render()` output and the DOM:** `render(id)` still sets the root `<svg id>`, and `renderSync(text, { id })` does the same; without an id the root has none. The id also prefixes the other ids the output writes, and an embedded diagram's nested `<svg>` never gets one. The `container` argument is accepted and ignored. `render()` never draws the error image into the page: it only throws, and only `run()` and `mount()` put the error image in the failing element.
- **CDN plugins:** A plugin's script tag registers it through `globalThis.mermaidPlugins`; load it before or after `mermaid.min.js`.
- **Packages:** `@mermaid-js/mermaid-zenuml` is replaced by the built-in `@mermaid-js/diagram-zenuml`. The tiny build (`mermaid.tiny.js`) is gone: use `@mermaid-js/mermaid-base` with only the diagram packages you need. The classic single-file build (`mermaid.min.js`) is still published, with every diagram type and without the optional plugins.
- **Call `bindFunctions?.(el)` (or `mermaid.mount`):** Required after setting `el.innerHTML = svg` when interaction or HTML-label plugins are registered.
- **Unknown diagram text:** `detectType()`, `parse()` and `render()` throw a `MermaidError` with `code: 'UNSUPPORTED_DIAGRAM'` instead of v12's `UnknownDiagramError`.
- **Config is frozen after `initialize()`:** `mermaidAPI.getConfig()`, `setConfig()` and `reset()` have no replacement. Pass config to `initialize()`, or per call with `render(id, text, { config })`.
- **Custom plugins & parser:** v12 JISON/D3 external diagrams and `@mermaid-js/parser` are replaced by v13 DOM-free plugins and `@mermaid-js/language-service`.

## Labels and Text {#labels-and-text}

- **SVG `<text>` by default:** `<b>`, `<i>`, `<u>`, `<s>`, `<sub>`, `<sup>`, `<br>`, and inline links are rendered directly to SVG without DOMPurify — see **[Common Label Handling](../intro/common-label-handling.md)**. Other raw HTML tags (such as `<table>` or `<div>`) render literally as text, with an `HTML_NOT_RENDERED` warning.
- **`<img>` in labels:** Off by default. The integrator turns it on with `mermaid.initialize({ imageLabels: true })`; diagram text cannot.
- **`\n` in labels:** A written `\n` breaks the line in every label of every diagram type.
- **Full HTML labels (breaking change for HTML tables/divs):** `@mermaid-js/plugin-html-labels` (and DOMPurify) is no longer in the default `mermaid` package. Install it and register `htmlLabels`, or switch to `@mermaid-js/mermaid-max` and call `mermaid.initialize({ htmlLabels: true })` (in `mermaid-max` the plugin is installed but off, and diagram text cannot turn it on). Then run `bindFunctions?.(el)` (or `mount` / `run`). HTML labels are browser-only and unsupported in server rendering.
- **Markdown labels:** Markdown is read only in a quoted markdown string (`` A["`**bold**`"] ``), the same in every diagram type. In every other label it is plain text by default, with a `MARKDOWN_NOT_READ` warning. Six diagram types whose labels v12 read as Markdown without backticks keep doing so: state, requirement, mindmap, ER, kanban and architecture set `<type>.markdownAlwaysOn: true` by default. Class labels are plain text, because a private member such as `- String id` would otherwise be read as a list item; opt in with `class.markdownAlwaysOn: true`. Set `markdownAlwaysOn: true` to read every label as Markdown, or `<type>.markdownAlwaysOn: false` to turn it off for one type.

## Optional Plugins & Layouts {#plugins}

When upgrading to Mermaid v13, **upgrade `@mermaid-js/layout-elk` to v13 at the same time**. Registering the v13 plugin with Mermaid v12 can cause `layoutRenderer.render is not a function` when rendering a flowchart, even with the default layout.

On v12, the standard `mermaid` package already includes ELK, so you can remove the separate plugin and its registration call. With `@mermaid-js/tiny` v12, register `@mermaid-js/layout-elk@1.0.2` to use ELK.

| v12 Feature | v13 Package & Registration |
| :--- | :--- |
| `layout: 'elk'` *(without the package, `elk` falls back to the built-in `'layered'` layout with an `ELK_NOT_INSTALLED` warning)* | `@mermaid-js/layout-elk` → `mermaid.registerPlugins([elkLayouts])` *(or `registerLayoutLoaders(elkLayouts)`)* |
| `layout: 'tidy-tree'` *(without the package: the built-in `'tree'` layout with a `TIDY_TREE_NOT_INSTALLED` warning)* | `@mermaid-js/layout-tidy-tree` → `mermaid.registerPlugins([tidyTreeLayouts])` *(or `registerLayoutLoaders(tidyTreeLayouts)`)* |
| `layout: 'grid'` *(without the package: the built-in layout with a `GRID_NOT_INSTALLED` warning)* | `@mermaid-js/layout-grid` → `mermaid.registerPlugins([gridLayouts])` *(or `registerLayoutLoaders(gridLayouts)`)* |
| `click A callback` / actor menus | `@mermaid-js/plugin-interactions` → `mermaid.registerPlugins([interactions])` + `securityLevel: 'loose'` |
| `fa:fa-car` & icon shapes | `@mermaid-js/plugin-icons` → `mermaid.registerPlugins([icons])` + `registerIconPacks([...])` *(page Font Awesome CSS no longer applies)* |
| `` `$$…$$` `` math | `@mermaid-js/plugin-math` → `mermaid.registerPlugins([math])` *(SVG paths, no KaTeX CSS)* |
| `handDrawn: true` / `look: 'handDrawn'` | `@mermaid-js/plugin-hand-drawn` → `mermaid.registerPlugins([handDrawn])` |
| `htmlLabels: true` | `@mermaid-js/plugin-html-labels` → `mermaid.registerPlugins([htmlLabels])` |

`mermaid.registerPlugins([...])` accepts diagrams, extensions, and layout loader arrays together. `registerExternalDiagrams([...])` keeps its v12 diagrams-only contract and throws a `TypeError` if passed an extension or layout.

To get v12's feature set without registering each plugin individually, install **`@mermaid-js/mermaid-max`** — it pre-registers all browser-compatible first-party plugins (`math`, `htmlLabels`, `handDrawn`, `icons`, `interactions`) and layouts (`elk`, `grid`, `tidy-tree`). HTML labels stay off there until you call `mermaid.initialize({ htmlLabels: true })`.

A diagram that uses a feature whose plugin is not registered still renders, and `result.warnings` says what was skipped: `ELK_NOT_INSTALLED`, `GRID_NOT_INSTALLED`, `TIDY_TREE_NOT_INSTALLED`, `ICON_NOT_RENDERED`, `MATH_NOT_RENDERED`, `HTML_NOT_RENDERED`, `CALLBACK_IGNORED`. See **[Packages & Bundles](./packages.md)**, **[Plugins & Layouts](./plugins.md)**, or generate setup code with the **[Interactive Builder](./usage.md#install)**.

## `securityLevel` {#securitylevel}

- **`'strict'` *(default)*:** Allows `http:`, `https:`, `mailto:`, and relative links; blocks JS callbacks.
- **`'stricter'` *(new)*:** Relative links only (`/docs`, `#id`).
- **`'loose'`:** Enables JS click callbacks when `@mermaid-js/plugin-interactions` is registered.
- **`'sandbox'`, `'antiscript'`, `dompurifyConfig`, `themeCSS`:** Legacy levels map to `'strict'` with a warning; `dompurifyConfig` and `themeCSS` are removed.

## Limits & Errors {#limits}

- **Structured `MermaidError` & positioned warnings:** Failed renders throw `MermaidError { code, message, shortMessage, line, column, diagnostics }` instead of JISON `err.hash`. `error.message` is a multi-line formatted code frame; read `error.shortMessage` (or `error.diagnostics[0].message` on parse errors) when you want a single-line summary. Warnings return in `result.warnings` instead of `console`, with optional UTF-16 `range` and `related` spans when produced by preprocessing or parsing.
- **Config keys in diagram text:** Frontmatter and directives can no longer set every key. An unknown key is dropped with `CONFIG_UNKNOWN_KEY`, a key removed in v13 with `CONFIG_REMOVED_KEY`, and an integrator-only key (such as `securityLevel`, `maxEdges` or `htmlLabels` on `mermaid-max`) with `CONFIG_SECURE_KEY`. Set integrator-only keys in `mermaid.initialize()`.
- **Resource `limits`:** Bounds input size (`maxSourceLength`, v12's `maxTextSize`), edges (`maxEdges`), nodes (`maxNodes`), depth (`maxDepth`), output size (`maxOutputLength`), and layout work (`maxLayoutWork`); exceeding one rejects with `code: 'LIMIT'`. Configure via `mermaid.initialize({ limits })`.

## Changed Defaults {#changed-defaults}

- **`flowchart.curve`:** Default changes from `basis` to `rounded` (straight segments with rounded corners). Set `curve: basis` to keep v12's S-curves.
- **`maxEdges`:** Default rises from 500 to 5,000.
- **`startOnLoad`:** `false` when `mermaid` is imported from npm (was `true`); still `true` in the CDN builds.

## Themes, Rasterizers & Fonts {#themes-css-and-fonts}

- **Default theme & geometry:** `default` and `dark` are new themes in v13, and `default` is what every diagram type draws in. v12's `default` and `dark` are now `theme: 'classic'` and `theme: 'classic-dark'`: set those to keep v12's colours. `theme: 'auto'` follows `prefers-color-scheme`. `look` is ignored with a `LOOK_REMOVED` warning — neo and classic geometry come from the chosen theme. `look: handDrawn` needs `@mermaid-js/plugin-hand-drawn`.
- **CSS targeting the SVG:** Rules that target element ids, `<marker>`, `.label-container`, or the `<style>` element inside the SVG must move to the kept class names and `--mermaid-*` CSS variables.
- **Server SVG rasterizers (`sharp`, `resvg`, Inkscape):** Pass `output: { cssVariables: false }` to emit static hex/RGB colors instead of CSS Color 5 expressions.
- **Fonts:** Every theme except the four `redux` themes defaults to `Arimo, Arial, "Liberation Sans", Helvetica, sans-serif`. The `redux` themes keep Recursive in front of that stack, as in v12; render them on a server with the `mermaid/fonts/recursive.json` table, or text measured as Arimo overflows where Recursive is loaded (it is 4 to 25% wider). For server-side `Trebuchet MS`, `Verdana`, or `Recursive Variable`, import metric tables from `mermaid/fonts/*.json` (see **[Themes & Fonts](./theming.md#fonts)**).
