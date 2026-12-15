---
title: Editor Tooling
description: 'Embed Mermaid diagnostics, autocomplete, hover docs, go-to-definition, and rename in CodeMirror 6, Monaco, VS Code, Neovim, Zed, or custom editors.'
outline: 'deep'
---

# Editor Tooling (CodeMirror, Monaco & LSP)

First-party language packages provide live diagnostics, autocomplete, hover docs, go-to-definition, symbol rename, folding, and cursor ↔ SVG mapping across 33 diagram grammars.

## CodeMirror 6 (`@mermaid-js/language-service-codemirror`)

```bash
npm install codemirror @mermaid-js/language-service-codemirror @mermaid-js/diagram-flowchart
```

```ts
import { EditorView, basicSetup } from 'codemirror';
import { mermaid } from '@mermaid-js/language-service-codemirror';

async function start() {
  new EditorView({
    doc: 'flowchart LR\n  A --> B',
    extensions: [basicSetup, await mermaid()],
    parent: document.querySelector('#editor')!,
  });
}
void start();
```

## Monaco (`@mermaid-js/language-service-monaco`)

```bash
npm install monaco-editor @mermaid-js/language-service-monaco @mermaid-js/diagram-sequence
```

```ts
import * as monaco from 'monaco-editor';
import { registerMermaid } from '@mermaid-js/language-service-monaco';

async function start() {
  await registerMermaid(monaco);
  monaco.editor.create(document.querySelector('#editor')!, {
    value: 'sequenceDiagram\n  Alice->>Bob: Hi',
    language: 'mermaid',
  });
}
void start();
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

async function start() {
  const service = createLanguageService();
  await service.preload({ types: ['flowchart', 'sequence'] }); // omit to load all 33 facets

  const doc = service.update('uri://diagram.mmd', 'flowchart LR\n  A --> B');
  console.log(doc.diagnostics());
}
void start();
```

Each diagram type's language support comes from its `@mermaid-js/diagram-<type>` package, an optional peer. Install the ones you edit. A bundler resolves the rest at build time, so mark the missing ones as external, or the build can fail.

Do not `await` the setup at the top level of a Vite entry: the language chunks import from the entry, so it never finishes loading. Run it from a function, as above.
