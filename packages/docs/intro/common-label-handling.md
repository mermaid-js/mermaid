---
description: 'Unified label handling in Mermaid v13: plain labels, Markdown strings, line breaks, supported HTML tags, inline hyperlinks, inline images, security rules, and configuration.'
---

# Common Label Handling

Mermaid v13 reads and lays out labels through one shared pipeline across diagram types. Instead of each diagram inventing its own escaping, wrapping, or formatting rules, every label goes through the same label handler, inline layout engine, and SVG writer.

## Overview

A **label** (or string) is any visible text attached to a diagram element — a node box, an arrow, a participant, a note, a state, or a title. Across Mermaid v13, labels follow one shared set of rules for formatting, line breaks, HTML tags, links, and images.

Depending on how you want your text to be drawn, a label is read either as a **plain label** (text shown as written) or as a **Markdown string** (formatted text with bold, italics, lists, and code spans).

## Plain Labels vs Markdown Strings

- **Plain labels** show your text literally as you type it. Characters like `*`, `_`, or `` ` `` appear verbatim, so writing `A[**Hello**]` draws `**Hello**`. Basic HTML tags such as `<b>`, `<i>`, and `<br>` still work, and written `\n` creates a line break.
- **Markdown strings** interpret Markdown formatting inside the label — turning `**Hello**` into **Hello**, `*world*` into *world*, `- item` into a bullet list, and `` `code` `` into monospace text.

### How to choose between them

By default, top-level `markdownAlwaysOn` is `false`: labels are read in **plain mode** unless wrapped in a **quoted Markdown string** (double quotes surrounding backticks, `` "`…`" ``). To preserve Mermaid v12 behavior, six diagram types that read plain labels as Markdown in v12 default their own section's `markdownAlwaysOn` to `true`: **ER (`er`)**, **Requirement (`requirement`)**, **Kanban (`kanban`)**, **Architecture (`architecture`)**, **Mindmap (`mindmap`)**, and **State (`state`)**. All other diagram types (including **Class (`class`)**, where a leading `- ` is UML private visibility) keep plain mode by default.

| Form | Mode (when `markdownAlwaysOn: false`) | Example | Drawn output |
| --- | --- | --- | --- |
| Plain label | `plain` | `A[**Hello**]` | `**Hello**` (literal text; emits `MARKDOWN_NOT_READ`) |
| Bare backticks | `plain` | `` A[`Hello`] `` | `` `Hello` `` (literal backticks when Markdown mode is off) |
| Quoted Markdown string | `markdown` | `` A["`**Hello**`"] `` | **Hello** |

When Markdown mode is off, bare backticks without enclosing double quotes are drawn literally; when `markdownAlwaysOn: true` is active (either by diagram default or explicitly configured), bare backticks inside a label produce inline code spans.

```mermaid-example
flowchart LR
  P[Plain label: **not bold** and *not italic*]
  B[`Bare backticks stay literal`]
  M["`Markdown string: **bold**, *italic*, and _emphasis_`"]
  P --> B --> M
```

> **Note:** Because `` "`…`" `` uses backticks as its outer delimiter, backtick inline code spans (`` `code` ``) cannot appear inside a quoted Markdown string — enable `markdownAlwaysOn: true` (below) to use inline code spans in labels.

### `markdownAlwaysOn`

If you want every label in a diagram to be read as Markdown without wrapping each label in `` "`…`" ``, enable `markdownAlwaysOn`. You can set it globally or per diagram type (such as `flowchart.markdownAlwaysOn`, `sequence.markdownAlwaysOn`, or `er.markdownAlwaysOn`) via `mermaid.initialize()` or YAML frontmatter. Within the same configuration layer, a per-diagram value overrides the top-level setting; across layers, `initialize()` and diagram text override a diagram type's default.

The six diagram types whose schema defaults `markdownAlwaysOn` to `true` (`er`, `requirement`, `kanban`, `architecture`, `mindmap`, `state`) can opt back into plain mode by setting `markdownAlwaysOn: false` globally or in their diagram section (for example `er.markdownAlwaysOn: false`).

```mermaid-example
---
config:
  markdownAlwaysOn: true
---
flowchart LR
  A[**Auth** service\nChecks `JWT` tokens] --> B[*Billing* API\n- Invoices\n- Refunds]
```

Per-diagram frontmatter example:

```mermaid-example
---
config:
  sequence:
    markdownAlwaysOn: true
---
sequenceDiagram
  Alice->>Bob: Send **signed** `POST /orders`
  Bob-->>Alice: Return _201 Created_
```

### `markdownAutoWrap`

In flowcharts, Markdown labels automatically wrap long lines to fit their container (`markdownAutoWrap: true` by default). Set `markdownAutoWrap: false` to disable automatic wrapping in flowchart Markdown labels so they break only at explicit line breaks (`\n`, `<br>`, or newlines inside the string). Other diagrams that enforce a finite label width (such as mindmap via `mindmap.maxNodeWidth`) continue to wrap at their own width.

## Line Breaks & Whitespace

Line breaks behave consistently across plain labels and Markdown strings:

- **Written `\n`:** a literal backslash followed by `n` (case-insensitive) breaks the line in every label, whether plain or Markdown.
- **`<br>` / `<br/>`:** breaks the line in both plain labels and Markdown strings.
- **Multiline Markdown strings:** actual line breaks inside `` "`…`" `` start new lines.
- **Blank-line collapsing:** blank lines between written lines are dropped.
- **Trailing break removal:** trailing whitespace, trailing `\n`, and trailing `<br>` tags at the end of a label are removed.
- **Math exception (`$$…$$`):** written `\n` sequences inside `$$…$$` (for example `\neq` or `\nabla`) are left untouched so TeX commands keep working.

```mermaid-example
flowchart LR
  A[First line\nSecond line\nThird line]
  B[HTML break<br>Second line<br/>Third line<br>]
  C["`Multiline
  Markdown

  blank line collapsed`"]
  A --> B --> C
```

## Supported HTML Tags & Escaping

A small, fixed set of HTML tags renders natively to SVG in both plain labels and Markdown strings. Character entities such as `&amp;`, `&lt;`, `&gt;`, `&quot;`, and numeric references decode cleanly.

| Tag(s) | Effect | Notes |
| --- | --- | --- |
| `<br>`, `<br/>` | Line break | Same effect as written `\n` |
| `<b>`, `<strong>` | **Bold** | Combines with other styles |
| `<i>`, `<em>` | *Italic* | Combines with other styles |
| `<u>`, `<ins>` | Underline | Drawn via SVG `text-decoration` |
| `<s>`, `<strike>`, `<del>` | Strikethrough | Drawn via SVG `text-decoration` |
| `<sub>` | Subscript | Scaled and shifted down |
| `<sup>` | Superscript | Scaled and shifted up |
| `<a href="…">…</a>` | Inline hyperlink | Enabled by default; see [Inline Links](#inline-links-hyperlinks) |
| `<img src="…" />` | Inline image | Requires `imageLabels: true`; see [Inline Images](#inline-images) |

### Unsupported Tags Stay Literal

In native SVG mode (the default), any tag outside the table above — including `<span>`, `<div>`, `<style>`, and `<script>…</script>` — is rendered safely as **literal text**, never dropped silently and never injected as raw HTML or SVG. The SVG writer escapes all character data automatically.

```mermaid-example
flowchart LR
  T[<b>Bold</b> <i>Italic</i> <u>Underline</u> <s>Strike</s><br>H<sub>2</sub>O and x<sup>2</sup>]
  E[Entities: 2 &lt; 3 &amp; 4 &gt; 1]
  U["Literal tags: <span>safe</span> and <script>alert(1)</script>"]
  T --> E --> U
```

### Extended HTML Tags (`@mermaid-js/plugin-html-labels`)

When your site registers [`@mermaid-js/plugin-html-labels`](../config/plugins.md) and enables `htmlLabels: true` (browser DOM only), Mermaid renders labels through `<foreignObject>` and DOMPurify using a much broader allow-list of safe HTML elements:

- **Ruby annotations & line-break hints:** `<ruby>`, `<rt>`, `<rp>`, `<wbr>`
- **Semantic & inline text:** `<abbr>`, `<bdi>`, `<bdo>`, `<big>`, `<cite>`, `<code>`, `<data>`, `<dfn>`, `<kbd>`, `<mark>`, `<q>`, `<samp>`, `<small>`, `<span>`, `<time>`, `<var>`
- **Block & structural markup:** `<address>`, `<article>`, `<blockquote>`, `<div>`, `<dl>` / `<dt>` / `<dd>`, `<figure>` / `<figcaption>`, `<h1>`–`<h6>`, `<hgroup>`, `<hr>`, `<menu>`, `<ol>` / `<ul>` / `<li>`, `<p>`, `<pre>`, `<section>`
- **Tables:** `<table>`, `<caption>`, `<col>`, `<colgroup>`, `<thead>`, `<tbody>`, `<tfoot>`, `<tr>`, `<th>`, `<td>`

Unsafe or layout-breaking elements (such as `<script>`, `<style>`, `<iframe>`, `<form>`, `<input>`, `<svg>`, `<video>`, `<audio>`, `<details>`, and document landmarks like `<main>`/`<nav>`) remain disallowed: `<script>` and `<style>` are stripped by DOMPurify, and other disallowed tag-like text (such as `List<T>` or deprecated `<rb>`/`<rtc>`) stays escaped as visible text.

```mermaid-example
---
config:
  htmlLabels: true
---
flowchart LR
  R["<ruby>漢<rp>(</rp><rt>かん</rt><rp>)</rp>字<rp>(</rp><rt>じ</rt><rp>)</rp></ruby> annotations"]
  K["Press <kbd>Ctrl</kbd> + <kbd>K</kbd> to <mark>search</mark>"]
  R --> K
```

## Markdown Formatting

Inside a quoted Markdown string (`` "`…`" ``) or when `markdownAlwaysOn: true` is active, Mermaid supports the following Markdown syntax in addition to supported HTML tags:

| Syntax | Output | Notes |
| --- | --- | --- |
| `**bold**` or `__bold__` | **Bold** | Intra-word underscores (`snake_case`) stay literal |
| `*italic*` or `_italic_` | *Italic* | Can nest with bold (`***both***`) |
| `` `inline code` `` | Monospace code span | Escapes HTML tags, links, and images inside the span |
| `- item` or `* item` | Top-level bullet (`•`) | Left-aligned with hanging indent on wrapped lines |
| Indented `- item` / `* item` | Nested bullet (`◦`) | One level of nesting; wrapped lines align to item text |
| `\*`, `\_`, `` \` ``, `\[`, `\\` | Literal punctuation | Backslash escapes ASCII punctuation |

```mermaid-example
---
config:
  markdownAlwaysOn: true
---
flowchart LR
  Fmt["**Bold**, *italic*, __also bold__, _also italic_\nInline `const x = 1` and snake_case_var\nEscaped \*stars\* and \[brackets\]"]
  List["**Release checklist**\n- Run unit tests\n  - Verify core package\n  - Verify docs build\n- Publish release"]
  Fmt --> List
```

### The `MARKDOWN_NOT_READ` Warning

In plain mode (`markdownAlwaysOn: false`), Markdown syntax written in a plain label is drawn literally. When a plain label contains a Markdown emphasis pair (`**bold**`, `__bold__`, `*italic*`, `_italic_`), a Markdown link (`[text](url)` with a URL, path, or anchor destination), or (when `imageLabels: true`) a Markdown image (`![alt](url)`), Mermaid emits a single `MARKDOWN_NOT_READ` warning per render suggesting either a quoted Markdown string (`` "`…`" ``) or `markdownAlwaysOn: true`.

Ordinary text does not trigger this warning: `snake_case`, `__init__.py`, `2*3*4`, a lone `*`, `[x]`, `arr[0](x)`, `see [1](2)`, `[TODO](later)`, code spans, list markers, and TeX inside `$$…$$` stay quiet.

## Inline Links (Hyperlinks)

Mermaid v13 renders inline hyperlinks directly as SVG `<a>` elements in both plain labels and Markdown strings — no DOM or HTML labels plugin required. Inline links are **enabled by default** across all diagram types (except `tagsOnly` labels and literal tokens).

### Syntax

| Label mode | Syntax | Tooltip (`<title>`) | Target |
| --- | --- | --- | --- |
| Plain (or Markdown) | `<a href="url">text</a>` | `<a href="url" title="tip">text</a>` | Defaults to `_blank`; override with `target="_self\|_blank\|_parent\|_top"` |
| Markdown string | `[text](url)` | `[text](url "tip")` | Defaults to `_blank` |

- Inline links default to `target="_blank"`, and `SvgWriter` automatically adds `rel="noopener noreferrer"` on every `target="_blank"` link to prevent reverse tabnabbing.
- Any `target` value other than `_self`, `_blank`, `_parent`, or `_top` is dropped with a `LINK_TARGET_DROPPED` warning.
- A link can fill the entire label. For example, an XY chart can link a category to its sales report with `` x-axis ["`[Q1](https://example.com/sales)`", Q2, Q3] ``.
- In a Sankey diagram with a linked node label, the flows take no pointer events, so clicks reach the links under them. A page's own click or hover handlers on the flows don't fire in that diagram.
- Inline links render with `text-decoration="underline"` and `cursor="pointer"`, inheriting the label's text color so contrast stays readable across themes and custom `style`/`classDef` fills.
- Inline formatting (`<b>`/`**`, `<i>`/`*`, `` `code` ``, `<u>`, `<s>`, `<sub>`, `<sup>`) works inside link text.
- When a long link wraps across multiple lines, each wrapped line emits its own `<a><tspan>…</tspan></a>` carrying the same `href`, `target`, and `title`.
- Links written inside backtick code spans (`` `[text](url)` `` or `` `<a href="…">x</a>` ``) are drawn as literal monospace text.

### Examples Across Diagrams

#### Flowchart (plain `<a>`, Markdown `[text](url)`, formatting, tooltips, and code-span escaping)

> **Tip:** Inside double-quoted flowchart labels (`"…"`), use single quotes for Markdown link titles (`[API docs](https://mermaid.js.org 'Mermaid API')`) and HTML attributes (`<a href='…'>`).

```mermaid-example
flowchart LR
  P[Visit <a href="https://mermaid.js.org">Mermaid docs</a>\nOpen <a href="https://mermaid.js.org" target="_self" title="Mermaid homepage">same tab</a>]
  M["`Check [API docs](https://mermaid.js.org 'Mermaid API') for **details**
  Formatted [**bold** and *italic* link](https://mermaid.js.org)`"]
  P --> M
```

With `markdownAlwaysOn: true`, links can include inline code spans and backtick code spans keep link syntax literal:

```mermaid-example
---
config:
  markdownAlwaysOn: true
---
flowchart LR
  Fmt["Formatted [**bold** and `code` link](https://mermaid.js.org)"]
  Esc["Literal `[text](https://example.com)` and `<a href='https://example.com'>x</a>`"]
  Fmt --> Esc
```

#### Sequence diagram

```mermaid-example
sequenceDiagram
  Alice->>Bob: "`See [RFC 9110](https://httpwg.org/specs/rfc9110.html "HTTP Semantics")`"
  Bob-->>Alice: Check <a href="https://mermaid.js.org">status page</a>
  Note right of Bob: "`Review [**migration guide**](https://mermaid.js.org)`"
```

#### Class diagram & Mindmap

```mermaid-example
classDiagram
  class Documentation {
    +read()
  }
  note for Documentation "`See [Mermaid docs](https://mermaid.js.org)`"
```

```mermaid-example
mindmap
  root((Resources))
    Docs
      ["`[Mermaid Guide](https://mermaid.js.org)`"]
      [Open <a href="https://mermaid.live" title="Live Editor">Live Editor</a>]
```

### Coexistence with `click` and `link`

Existing diagram-level link directives attach links to whole nodes, tasks, or participant menus and remain unchanged:

| Diagram(s) | Existing directive | Scope |
| --- | --- | --- |
| `flowchart`, `agentflow`, `gantt`, `state` | `click id "url"` / `click id href "url"` | Whole node or task |
| `class` | `link Class "url" "tooltip"` | Whole class node |
| `sequence` | `link A: Label @ url` / `links A: {...}` | Participant popup menu |
| `kanban` | `kanban.ticketBaseUrl` + `ticket` | Card ticket link |

Because SVG forbids nested `<a>` elements, if a node is already wrapped in an outer `<a>` (from `click` or `link`), Mermaid flattens any inline link inside that node's label to plain text and emits a `NESTED_LINK` warning instead of emitting invalid nested `<a>` markup.

> **Note:** Nesting an `<a>` tag inside another `<a>` in the same label leaves the inner tag as literal text with no warning (unlike an inline link inside a node-level `click` or `link`, which flattens with `NESTED_LINK`).

### Link Security

Every inline link passes strict validation before anything reaches the SVG:

- **Attribute allow-list:** on `<a>`, only `href`, `target`, and `title` are read. All other attributes (including `onclick`, `style`, and unknown attributes) are discarded.
- **URL validation (`securityLevel`):**
  - `strict` (default): allows `http`, `https`, `mailto`, and relative URLs.
  - `loose`: same link URL allow-list as `strict` (and enables diagram click callbacks).
  - `stricter`: allows relative URLs only.
- **Custom schemes (`linkSchemes`):** integrators can replace the allowed scheme list via `mermaid.initialize({ linkSchemes: ['https', 'mailto'] })`. `linkSchemes` is integrator-only and cannot be set from diagram text.
- **Refused URLs:** `javascript:`, `vbscript:`, `data:`, `file:`, protocol-relative URLs (`//host`), and URLs containing `<` or `>` are unconditionally refused regardless of `linkSchemes`. Refused URLs emit a `URL_REFUSED` warning, and the link falls back to rendering its text without an `<a>` wrapper.

## Inline Images

Mermaid v13 can render inline images natively as SVG `<image>` elements without HTML labels or a browser DOM. Because external image URLs can trigger network requests (such as tracking pixels or SSRF in server-side renderers), inline images are **off by default** and must be enabled explicitly by the host page.

### Enabling Inline Images (Integrator-Only)

Enable `imageLabels` in `mermaid.initialize()`:

```js
mermaid.initialize({ imageLabels: true });
```

`imageLabels` is an **integrator-only** key: setting `imageLabels: true` in YAML frontmatter or directives is ignored. When `imageLabels` is `false` (the default, including on this documentation site), both `<img …>` and `![alt](url)` remain literal text.

### Syntax

| Label mode | Syntax | Sizing | Accessibility & tooltip |
| --- | --- | --- | --- |
| Plain (or Markdown) | `<img src="url" width="40" height="40" alt="Badge" title="Tip" />` | Explicit `width`/`height` or default | `alt` → `aria-label`; optional `title` → `<title>` |
| Markdown string | `![Badge](url)` or `![Badge](url "Tip")` | Default `5 × fontSize` square | `alt` → `aria-label`; optional title → `<title>` |

Pure CommonMark `![alt](url)` does not introduce custom sizing extensions. When you need explicit pixel dimensions inside a Markdown string, write an `<img width="…" height="…" />` tag inside the Markdown string.

### Deterministic Sizing

Inline images are sized deterministically during layout without fetching remote image dimensions:

| Attributes given | Rendered SVG box size |
| --- | --- |
| Both `width` and `height` | `width × height` (each must be `> 0` and `<= 4000` px) |
| Only `width` or only `height` | Square (`side × side`) using the provided dimension |
| Neither `width` nor `height` (including `![alt](url)`) | Square of `5 × fontSize` (for example, `80 × 80` px at `16 px` font size) |

Every SVG `<image>` is emitted with `preserveAspectRatio="xMidYMid meet"` so the image fits inside its layout box without distortion.

### Self-Contained Image Examples

Copy this snippet into a page initialized with `mermaid.initialize({ imageLabels: true })`. It uses a tiny inline raster PNG (`data:image/png;base64,…`) so it works offline without external network requests:

```js
import mermaid from 'mermaid';

mermaid.initialize({ imageLabels: true });

const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4b1oAAAPbAaUOqbuQAAAAAElFTkSuQmCC';

const diagram = `
flowchart LR
  Plain[<img src="${png}" width="32" height="32" alt="Mermaid badge" />\\nPlain HTML image]
  Md["\`![Mermaid badge](${png})
  Markdown image (default 5x fontSize)\`"]
  Sized["\`Sized in Markdown: <img src='${png}' width='24' height='24' alt='Small badge' />\`"]
  Plain --> Md --> Sized
`;

const { svg } = await mermaid.render('image-demo', diagram);
```

### Image Security

Every image URL (both `<img src>` and `![alt](url)`) is validated with `checkImageUrl`:

- **`strict` / `loose`:** allows `http`, `https`, relative URLs, and raster data URLs (`data:image/png`, `data:image/jpeg`, `data:image/gif`, `data:image/webp`).
- **`stricter`:** allows relative URLs and raster `data:image/*` data URLs only (blocks external `http`/`https` requests).
- **Refused sources:** `data:image/svg+xml` (which can execute scripts), `javascript:`, `mailto:`, protocol-relative `//host`, and custom `linkSchemes` are refused with a `URL_REFUSED` warning. When refused, Mermaid falls back to the image's `alt` text (if non-empty).

## Clickable Images

Combine an inline link and an inline image using either Markdown or HTML syntax (requires `imageLabels: true`):

```
flowchart LR
  Md["`[![Mermaid badge](https://example.com/badge.png)](https://mermaid.js.org 'Open Mermaid')`"]
  Html[<a href="https://mermaid.js.org" title="Open Mermaid"><img src="https://example.com/badge.png" width="32" height="32" alt="Mermaid badge" /></a>]
  Md --> Html
```

- When `imageLabels: true` and both URLs pass validation, Mermaid wraps the SVG `<image>` inside an SVG `<a href="…" target="…" rel="noopener noreferrer" cursor="pointer">` (with `<title>` when a tooltip is set).
- If the link URL is refused (`URL_REFUSED`), the image still renders without an anchor.
- If the image URL is refused (`URL_REFUSED`), its `alt` text (if present) remains linked.
- If `imageLabels: false` (default), `<img>` and `![alt](img)` stay literal text.

## Combinations & Configuration Matrix

Tags, Markdown formatting, written `\n` breaks, nested lists, inline code, and inline links compose freely in a single diagram:

```mermaid-example
---
config:
  markdownAlwaysOn: true
---
flowchart TB
  Start["**Build Pipeline** <sup>v13</sup>\nRun `pnpm check` before merging"]
  Docs["<u>Documentation</u>\n- Read [Common Label Handling](https://mermaid.js.org)\n  - Covers **Markdown** &amp; <i>HTML</i> tags\n  - Covers <a href='https://mermaid.live' title='Try it live'>Live Editor</a>\n- Check `securityLevel` rules"]
  Done["*Ready to ship*\nH<sub>2</sub>O &amp; <s>legacy hacks</s> removed"]
  Start --> Docs --> Done
```

### Text / ASCII Output (`format: 'ascii'`)

All 41 built-in diagram IDs support `format: 'ascii'`. Pass `styled: true` to receive `styledRows` alongside the text. Each row contains runs with visible text, a semantic role, and any supported author styling, such as bold or italic label text. Joining the runs in each row and separating the rows with newlines reconstructs `text`.

- **Inline links** draw their visible link text and emit one `ASCII_DROPPED` warning (`feature: 'link'`).
- **Inline images** (when `imageLabels: true`) fall back to their `alt` text (or the raw tag/Markdown source if `alt` is empty) and emit one `ASCII_DROPPED` warning (`feature: 'image'`).

### Configuration Reference

| Option | Default | Diagram text / frontmatter? | Purpose |
| --- | --- | --- | --- |
| `markdownAlwaysOn` | `false` (`true` for `er`, `requirement`, `kanban`, `architecture`, `mindmap`, `state`) | Yes (global or `<type>.markdownAlwaysOn`) | Read every label as Markdown without `` "`…`" `` wrappers |
| `markdownAutoWrap` | `true` | Yes | Automatically wrap long lines in flowchart Markdown labels (other diagrams wrap at their own width) |
| `imageLabels` | `false` | No (integrator-only) | Enable SVG-native `<img>` and Markdown `![alt](url)` labels |
| `securityLevel` | `'strict'` | No (integrator-only) | Controls allowed URL schemes (`strict`, `loose`, `stricter`) |
| `linkSchemes` | `['http', 'https', 'mailto']` | No (integrator-only) | Override allowed URL schemes for links under `strict` / `loose` |

### Warnings Reference

| Warning code | Trigger | Fallback behavior |
| --- | --- | --- |
| `MARKDOWN_NOT_READ` | Plain label contains emphasis pairs, `[text](url)`, or (when `imageLabels: true`) `![alt](url)` while `markdownAlwaysOn` is `false` | Drawn literally as written (once per render) |
| `URL_REFUSED` | Link `href` or image `src` fails `checkUrl` / `checkImageUrl` under active `securityLevel` | Link renders plain text without `<a>`; image renders `alt` text |
| `LINK_TARGET_DROPPED` | `<a target="…">` uses a value other than `_self`, `_blank`, `_parent`, or `_top` | Attribute is ignored and default target behavior applies |
| `ASCII_DROPPED` | `format: 'ascii'` encounters inline links (`feature: 'link'`), images (`feature: 'image'`), math, or icons | Links render link text; images render `alt` text or raw source |
| `NESTED_LINK` | Inline link appears inside a node already wrapped in `<a>` via `click` or `link` | Inner inline link is flattened to plain text so SVG stays valid |

## How Labels Are Processed

Internally, every diagram label flows through three stages:

1. **Label source** — decides whether the label is plain text or Markdown (based on `` "`…`" `` syntax or `markdownAlwaysOn`), resolves written `\n` line breaks, and cleans up blank lines and trailing breaks.
2. **Label layout** — parses supported HTML tags, Markdown formatting, character entities, inline links, inline images (when enabled), and extension spans such as math (`$$…$$`) and icons, then wraps lines using deterministic text measurement.
3. **SVG output** — writes inert, escaped SVG (`<text>`, `<tspan>`, `<a>`, `<image>`), without requiring a browser DOM or HTML labels.

### Exceptions

Every diagram label follows these rules, with two intentional exceptions:

- **Literal tokens and names (not labels):** `gitGraph` commit IDs, tags, and branches; `railroad` terminal tokens; `eventmodeling` frame names and literal data blocks; fixed text generated by a diagram type; and numeric/formatted values.
- **`tagsOnly` labels (such as diagram titles):** render supported HTML formatting tags (`<b>`, `<i>`, `<u>`, `<s>`, `<sub>`, `<sup>`, `<br>`) and decode character entities, but do not render inline links (`<a>`, `[text](url)`), inline images (`<img>`, `![alt](url)`), or inline boxes (math, icons).
