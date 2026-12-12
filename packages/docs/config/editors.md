---
title: Editor Tooling
description: 'Embed Mermaid diagnostics, autocomplete, hover docs, go-to-definition, and rename in CodeMirror 6, Monaco, VS Code, Neovim, Zed, or custom editors.'
outline: 'deep'
---

# Editor Tooling (CodeMirror, Monaco & LSP)

First-party language packages provide live diagnostics, autocomplete, hover docs, go-to-definition, symbol rename, folding, and cursor ↔ SVG mapping across 33 diagram grammars.

## CodeMirror 6 (`@mermaid-js/language-service-codemirror`)

```bash
npm install @mermaid-js/language-service-codemirror
```

```ts
import { EditorView, basicSetup } from 'codemirror';
import { mermaid } from '@mermaid-js/language-service-codemirror';

const view = new EditorView({
  doc: 'flowchart LR\n  A --> B',
  extensions: [basicSetup, await mermaid()],
  parent: document.querySelector('#editor')!,
});
```

## Monaco (`@mermaid-js/language-service-monaco`)

```bash
npm install @mermaid-js/language-service-monaco
```

```ts
import * as monaco from 'monaco-editor';
import { registerMermaid } from '@mermaid-js/language-service-monaco';

await registerMermaid(monaco);
monaco.editor.create(document.querySelector('#editor')!, {
  value: 'sequenceDiagram\n  Alice->>Bob: Hi',
  language: 'mermaid',
});
```

## LSP Server (`@mermaid-js/language-server`)

Requires **Node.js `>= 20.19`**. Speaks LSP over `--stdio` for `.mmd` and `.mermaid` files in VS Code, Neovim, Zed, Helix, or JetBrains:

```bash
npm install -g @mermaid-js/language-server
mermaid-language-server --stdio
```

## Headless API (`@mermaid-js/language-service`)

```ts
import { createLanguageService } from '@mermaid-js/language-service';

const service = createLanguageService();
await service.preload({ types: ['flowchart', 'sequence'] }); // omit to load all 33 facets

const doc = service.update('uri://diagram.mmd', 'flowchart LR\n  A --> B');
console.log(doc.diagnostics());
```
