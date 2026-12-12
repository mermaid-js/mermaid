---
title: Quickstart
description: 'Render your first Mermaid diagram in Markdown, an HTML page, JavaScript, or the CLI.'
outline: 'deep'
---

# Quickstart

Mermaid renders text definitions into **SVG** or **plain-text (`ascii`)** diagrams across Markdown tools, browsers, Node.js (`>= 20`), workers, and terminals.

```mermaid-example
flowchart LR
    Text[Diagram text] --> Engine[Mermaid]
    Engine --> SVG[SVG]
    Engine --> ASCII[ASCII / Unicode]
```

## 1. Markdown & Live Editor

In **GitHub, GitLab, Notion, Obsidian, VitePress, Docusaurus, and Astro**, use a `mermaid` fenced code block:

````markdown
```mermaid
flowchart LR
  A[Client] --> B[API] --> C[(Database)]
```
````

To sketch and share in the browser with no setup, open **[Mermaid Live Editor](https://mermaid.live)**.

## 2. HTML (CDN)

Drop `<pre class="mermaid">` elements into a page and include the ~1 KB loader script (diagram chunks load on demand):

```html
<pre class="mermaid">
  sequenceDiagram
    Alice->>Server: POST /orders
    Server-->>Alice: 201 Created
</pre>
<script src="https://cdn.jsdelivr.net/npm/mermaid@13/dist/mermaid.min.js"></script>
```

## 3. npm & CLI

```bash
npm install mermaid
```

```js
import mermaid from 'mermaid';

const { svg } = await mermaid.render('flow', 'flowchart LR\n  A --> B');
const { text } = await mermaid.render('flow-txt', 'flowchart LR\n  A --> B', {
  format: 'ascii',
});
```

Or render directly from a terminal:

```bash
npx mermaid render diagram.mmd --format ascii
npx mermaid render diagram.mmd --format svg > diagram.svg
```

For optional plugins, React/Vue `mount()`, SSR, or minimal-install `@mermaid-js/mermaid-base`, see **[Install & JS API](../config/usage.md)**.
