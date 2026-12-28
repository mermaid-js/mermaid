---
description: 'How Mermaid v13 picks, measures, and renders fonts in browsers and on servers, including Arimo, CJK, emoji, ready-made tables, and mermaid font-table.'
---

# Fonts

## The default

The default `fontFamily` setting and every built-in theme except the four `redux` themes use one font stack:

```css
Arimo, Arial, "Liberation Sans", Helvetica, sans-serif
```

The `redux`, `redux-color`, `redux-dark` and `redux-dark-color` themes draw in Recursive, as in v12, and put it in front of that stack:

```css
"Recursive Variable", Recursive, Arimo, Arial, "Liberation Sans", Helvetica, sans-serif
```

Mermaid ships no font file, so a page that picks a redux theme loads Recursive itself (for example [`@fontsource-variable/recursive`](https://www.npmjs.com/package/@fontsource-variable/recursive), or Google Fonts). Without it the stack falls through to Arimo or Arial, and the boxes fit that font.

::: warning Redux themes rendered on a server
In Node and under `deterministic: true`, text in a redux theme is measured with the Arimo table unless you pass `mermaid/fonts/recursive.json` in `fontTables` ([Under Node or `deterministic: true`](#under-node-or-deterministic-true)). Recursive is 4 to 25% wider than Arimo, so an SVG rendered on a server without that table overflows its boxes where Recursive is loaded.
:::

Font size and font weight still vary by theme (for example, the `redux` themes use weight `600`, while classic themes use `400`).

### Why these four fonts

Arimo, Arial, Liberation Sans, and Helvetica share the same character advance widths. Because all four have the same widths, Mermaid ships a single built-in sans-serif metric table (generated from Arimo, with `arial`, `liberation sans`, and `helvetica` as aliases) plus a Courier New table for monospace text and inline code (`courier new`, `courier`, `monospace`, `ui-monospace`, `andale mono`, `dejavu sans mono`, `liberation mono`, `menlo`, `monaco`, `pt mono`). Whichever of the four fonts draws the diagram, the boxes fit the text.

### What you see without loading a web font

| Platform | Font drawn by default |
| --- | --- |
| macOS | Arial (or Helvetica if Arial is absent) |
| Windows | Arial |
| Linux | Arimo if installed (`fonts-croscore` / `font-croscore` / `google-arimo-fonts`), otherwise Liberation Sans (`fonts-liberation` / `font-liberation` / `liberation-sans-fonts`) |

## Same glyphs everywhere

Mermaid ships font names and metric tables only. It never bundles font files and never writes `@font-face` or `@import` into generated SVGs.

Because `Arimo` is first in the default stack, a page that loads Arimo gets identical glyphs on macOS, Windows, and Linux without changing layout widths. A page that does not load Arimo falls through to Arial or Liberation Sans and still fits its boxes.

Load weights **400** and **700** (normal and italic). You do not need weight 600: the built-in table measurer treats weights `600` and up as bold, and when only `400` and `700` are declared, CSS maps weight `600` to `700`. (The `redux` themes use weight `600`, in Recursive; this applies to them when Recursive is not loaded and they fall through to Arimo.)

### Self-hosted (with a bundler)

Install [`@fontsource/arimo`](https://www.npmjs.com/package/@fontsource/arimo) (OFL-1.1) and import the four faces:

```bash
npm install @fontsource/arimo
```

```js
import '@fontsource/arimo/400.css';
import '@fontsource/arimo/400-italic.css';
import '@fontsource/arimo/700.css';
import '@fontsource/arimo/700-italic.css';
```

### From a font CDN

Load `@fontsource/arimo` stylesheets from jsDelivr:

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@fontsource/arimo@5/400.css" />
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@fontsource/arimo@5/400-italic.css" />
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@fontsource/arimo@5/700.css" />
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@fontsource/arimo@5/700-italic.css" />
```

Or load Arimo from Google Fonts:

```html
<link
  rel="stylesheet"
  href="https://fonts.googleapis.com/css2?family=Arimo:ital,wght@0,400;0,700;1,400;1,700&display=swap"
/>
```

## Server rendering

**Layout needs no fonts.** In Node (or any runtime without `<canvas>`, or when `deterministic: true` is set), Mermaid measures labels using its built-in Arimo and Courier New tables. `mermaid.render()` produces correctly sized SVGs even in a container with zero fonts installed.

**Rasterizing does.** Converting that SVG to PNG or PDF on a server (with `rsvg-convert` / `librsvg`, `resvg`, headless Chromium, or Inkscape) draws the text using whatever fonts exist on that machine. Install a package that provides Arimo (or Liberation Sans) so the rasterizer matches the layout widths:

| Distribution | Package for Arimo | Alternative (Liberation Sans) |
| --- | --- | --- |
| Debian / Ubuntu | `fonts-croscore` | `fonts-liberation` |
| Alpine | `font-croscore` | `font-liberation` |
| Fedora | `google-arimo-fonts` | `liberation-sans-fonts` |

### Dockerfile lines

Debian / Ubuntu:

```dockerfile
RUN apt-get update && apt-get install -y --no-install-recommends fonts-croscore fontconfig && rm -rf /var/lib/apt/lists/*
```

Alpine:

```dockerfile
RUN apk add --no-cache font-croscore fontconfig
```

Fedora:

```dockerfile
RUN dnf install -y google-arimo-fonts fontconfig && dnf clean all
```

Check that fontconfig resolves the default stack to Arimo inside the image:

```bash
fc-match 'Arimo, Arial, "Liberation Sans", Helvetica, sans-serif'
```

## Emoji and CJK

### Measured by rule (1 em)

Without a font table for CJK or emoji, Mermaid's table measurer sizes wide characters by rule:

- **CJK characters** (Han ideographs, Hiragana, Katakana, Hangul, and fullwidth forms) measure **1 em** per character in proportional text, and **1.2 em** (two 0.6 em cells) in monospace.
- **Emoji** measure **1 em** per glyph (**1.2 em** in monospace).
- **A joined emoji sequence is one glyph.** Sequences joined with U+200D (`👨‍👩‍👧‍👦`, `👩‍❤️‍👨`, `❤️‍🔥`), regional-indicator flag pairs (`🇸🇪`), subdivision tag flags (`🏴󠁧󠁢󠁥󠁮󠁧󠁿`), skin-tone modifiers (`👋🏽`), keycap sequences (`1️⃣`), and symbols with variation selector U+FE0F (`❤️`) each measure as a single 1 em glyph rather than 1 em per code point. Wrapped labels break only between sequences, never inside one.

### Emoji width differences

Emoji widths are not identical across platforms or Unicode versions:

- Emoji fonts differ in glyph aspect ratio (Apple Color Emoji, Noto Color Emoji, Segoe UI Emoji, and Twemoji can draw slightly wider than 1 em).
- An older emoji font or older Unicode version that does not know a newer ZWJ sequence draws its component emoji side-by-side instead of joining them, which renders wider than the 1 em Mermaid measured.

### Fonts to install for rasterizing CJK and emoji

Install CJK and color emoji packages alongside the default stack font when rasterizing diagrams that contain CJK or emoji on Linux:

| Distribution | CJK package | Color emoji package |
| --- | --- | --- |
| Debian / Ubuntu | `fonts-noto-cjk` | `fonts-noto-color-emoji` |
| Alpine | `font-noto-cjk` | `font-noto-emoji` |
| Fedora | `google-noto-sans-cjk-fonts` | `google-noto-color-emoji-fonts` |

## Other fonts

### In a browser

Any web font loaded on the page works automatically. When a `<canvas>` (or `OffscreenCanvas`) is available and `deterministic` is not `true`, Mermaid measures labels with the browser's canvas text metrics in whatever font is loaded, and invalidates its cache if web fonts finish loading later. Set `fontFamily` in `initialize()` or in diagram front matter:

```js
mermaid.initialize({ fontFamily: '"Inter", sans-serif' });
```

### Under Node or `deterministic: true`

When no canvas is available (Node, workers without `OffscreenCanvas`) or when `deterministic: true` is set, Mermaid uses metric tables. Any font family without a table falls back to the built-in Arimo table unless you pass one in `fontTables`.

`fontTables` is an integrator-only option (`initialize()` or per-call `render()` config) — diagram front matter and `%%{init}%%` cannot set it.

#### Ready-made tables

`mermaid` ships three opt-in metric tables (JSON only, no font files) for the v12 default fonts:

- `mermaid/fonts/trebuchet-ms.json` — Trebuchet MS (regular and bold)
- `mermaid/fonts/verdana.json` — Verdana (regular and bold)
- `mermaid/fonts/recursive.json` — Recursive Variable (regular at weight 400, bold at weight 600 to match the `redux` themes; aliases `recursive`)

```js
import mermaid from 'mermaid';
import trebuchet from 'mermaid/fonts/trebuchet-ms.json' with { type: 'json' };
import verdana from 'mermaid/fonts/verdana.json' with { type: 'json' };

mermaid.initialize({
  fontFamily: '"trebuchet ms", verdana, arial, sans-serif',
  fontTables: [trebuchet, verdana],
});
```

For Recursive:

```js
import mermaid from 'mermaid';
import recursive from 'mermaid/fonts/recursive.json' with { type: 'json' };

mermaid.initialize({
  fontFamily: '"Recursive Variable", arial, sans-serif',
  fontTables: [recursive],
});
```

#### Generating a table with `mermaid font-table`

Use the built-in CLI command `mermaid font-table` to generate a `fontTables` entry from any TTF, OTF, or WOFF2 font file (including variable fonts). WOFF 1 and font collections (`.ttc` / `.otc`) are not supported.

```bash
npx mermaid font-table <font-file> [options]
```

Key options:

- `--bold <file>` — separate bold font file (without it, bold uses regular widths unless `--weight` gives a bold weight on a variable font)
- `--family <name>` — family name the table measures (defaults to the font's `name` table)
- `--alias <name>` — additional family name measured with the table (repeatable)
- `--weight <regular>[,<bold>]` — `wght` axis value(s) for a variable font (e.g. `--weight 400,700` or `--weight 400,600`)
- `--ranges <list>` — comma-separated extra Unicode blocks: `latin-ext` (`U+0100–U+024F`), `greek` (`U+0370–U+03FF`), `cyrillic` (`U+0400–U+04FF`)
- `-o, --output <file>` — write JSON to `<file>` instead of stdout

**Worked example: variable WOFF2 font**

Read regular (400) and bold (700) widths from a single variable WOFF2 file:

```bash
npx mermaid font-table Inter-Variable.woff2 \
  --weight 400,700 \
  --family "Inter" \
  --alias "Inter Variable" \
  -o inter.json
```

**Worked example: extra scripts with `--ranges`**

By default, a generated table (`format: 1`) stores printable ASCII (`U+0020–U+007E`) and Latin-1 (`U+00A0–U+00FF`). Letters outside those blocks (and outside CJK/emoji rules) use the font's mean lowercase width, except Cyrillic letters, which use the width of its `n`, `N` or `m`. Pass `--ranges` to emit a `format: 2` table with exact widths for extended Latin, Greek, and Cyrillic:

```bash
npx mermaid font-table NotoSans-Regular.ttf \
  --bold NotoSans-Bold.ttf \
  --ranges latin-ext,greek,cyrillic \
  -o noto-sans.json
```

Pass the generated JSON in `fontTables`:

```js
import { readFileSync } from 'node:fs';
import { createMermaid } from 'mermaid';

const notoSans = JSON.parse(readFileSync('./noto-sans.json', 'utf8'));
const mermaid = createMermaid();
mermaid.initialize({
  fontFamily: '"Noto Sans", sans-serif',
  fontTables: [notoSans],
});

const { svg } = await mermaid.render('diagram', 'flowchart LR\n  A[Привет] --> B[Γεια]');
```

If you use `renderSync()` with `fontTables`, call `await mermaid.prepare(text, options)` before `mermaid.renderSync(text, options)` so the lazy font-table reader and diagram plugin are loaded for those options. For tables supplied through `initialize()`, `await mermaid.preload({ types: ['flowchart'] })` also loads them ahead of time.

## Limits

### A machine with none of the named fonts

If neither Arimo, Arial, Liberation Sans, nor Helvetica is installed or loaded on the viewing or rasterizing machine, text falls back to the platform's generic `sans-serif` (for example, DejaVu Sans on a minimal Linux system). Because that fallback font can have wider glyphs than Arimo and Arial, labels may clip or overflow their boxes. Mermaid does not detect missing fonts at run time — either load Arimo on the page or install one of the stack packages on the server.

### Latin text inside a CJK font

In the table measurer, CJK characters use the 1 em rule while Latin characters use the resolved font table (the Arimo table by default). If `fontFamily` lists a CJK font first (for example, `"Noto Sans SC", sans-serif` or `"Hiragino Sans", sans-serif`), Latin letters are drawn by that CJK font — whose Latin glyphs often have different widths from Arimo and Arial — while still being measured with the Arimo table.

To keep Latin widths accurate alongside CJK text, either:

- keep the default Latin stack ahead of the CJK font so Latin glyphs draw in Arimo/Arial/Liberation Sans and CJK glyphs fall through to the CJK font:

  ```css
  Arimo, Arial, "Liberation Sans", Helvetica, "Noto Sans SC", sans-serif
  ```

- or generate a `fontTables` entry for the CJK font with `mermaid font-table` so its Latin advances are measured directly (CJK characters continue to use the 1 em rule).

<!--- cspell:ignore croscore dejavu fontconfig fullwidth Inkscape keycap librsvg resvg rsvg wght Γεια --->
