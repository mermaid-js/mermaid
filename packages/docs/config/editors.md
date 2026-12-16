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

## Map the diagram to its source (AST)

Every diagram Mermaid parses becomes an abstract syntax tree (AST). Each node in the tree records where it came from in your text (`range`, as UTF-16 offsets) and gets an id built from the names you wrote. The rendered SVG carries the same id in a `data-ast` attribute, so you can go from a clicked shape to its source, or from the cursor to the shape, with a lookup instead of a parser of your own. [Try it live](/v13/#ast).

::: warning Internal and experimental
The AST is internal and experimental. Its shape, node types, ids and `data-ast` attributes can change in any release, without a major version bump. Pin the exact Mermaid version you build on, and expect to update your code when you upgrade.
:::

```mermaid
flowchart LR
  A[Write docs] -->|ship| B(Readers)
  A --> C{Happy?}
```

| Element                       | AST id    |
| ----------------------------- | --------- |
| node `A`                      | `n:A`     |
| the 2nd mention of node `A`   | `n:A@2`   |
| edge `A --> B`                | `e:A>B`   |
| the 2nd parallel `A`→`B` edge | `e:A>B#2` |
| subgraph `one`                | `s:one`   |
| 3rd unnamed `chain` statement | `chain:3` |

The ids never depend on offsets, so they stay the same when you edit a label or an unrelated line. Ids that count do depend on what comes before them: a new mention of `A` above the second one turns `n:A@2` into `n:A@3`, an earlier `A --> B` edge turns `e:A>B` into `e:A>B#2`, and an unnamed statement inserted before `chain:2` turns it into `chain:3`. If you keep an id across edits, look it up again after the source changes. A `%`, `>`, `@` or `#` inside a name is percent-encoded (`%25`, `%3E`, `%40`, `%23`). Every built-in diagram type writes `data-ast`, not just flowcharts: a sequence message is `m:Alice>Bob`, a class is `n:Animal`.

### Read the AST

`mermaid.prepare()` parses the text and returns the AST with the rest of the parse:

```ts
import mermaid from 'mermaid';

async function start() {
  const source = 'flowchart LR\n  A[Write docs] -->|ship| B(Readers)\n  A --> C{Happy?}';
  const { parse } = await mermaid.prepare(source);
  console.log(parse.ast);
}
void start();
```

For the diagram above, the tree is (ranges are `[start, end)` offsets into `source`):

```text
Document  doc       [0, 67]
├─ Header  header:1  [0, 12]   flowchart LR
├─ Chain   chain:1   [15, 49]  A[Write docs] -->|ship| B(Readers)
│  ├─ Node  n:A       [15, 28]  A[Write docs]
│  ├─ Node  n:B       [39, 49]  B(Readers)
│  └─ Edge  e:A>B     [15, 49]  linkRange [28, 39] ` -->|ship| `, label "ship" [33, 37]
└─ Chain   chain:2   [52, 67]  A --> C{Happy?}
   ├─ Node  n:A@2     [52, 53]  A
   ├─ Node  n:C       [58, 67]  C{Happy?}
   └─ Edge  e:A>C     [52, 67]
```

Nodes carry their own fields as well, such as a flowchart node's `nameRange`, `shape` and `label` (with its own `range`), or an edge's `from`, `to` and `linkRange`.

### Click the diagram, select the source

The language service's `rangeOf(id)` and `astAt(offset)` do the lookups in both directions:

```ts
import mermaid from 'mermaid';
import { createLanguageService } from '@mermaid-js/language-service';

async function start() {
  const source = 'flowchart LR\n  A[Write docs] -->|ship| B(Readers)\n  A --> C{Happy?}';
  const service = createLanguageService();
  await service.preload({ types: ['flowchart'] });
  const doc = service.update('uri://diagram.mmd', source);

  const el = document.querySelector('#diagram')!;
  el.innerHTML = (await mermaid.render('diagram', source)).svg;

  // Diagram → source: the clicked element's id, then its range.
  el.addEventListener('click', (event) => {
    const id = (event.target as Element).closest('[data-ast]')?.getAttribute('data-ast');
    const range = id ? doc.rangeOf(id) : undefined;
    if (range) console.log(id, source.slice(range.start, range.end)); // n:B B(Readers)
  });

  // Source → diagram: the ids around the cursor, innermost first, e.g.
  // ['n:A@2', 'e:A>C', 'chain:2']. Try each id as it is first: most repeated mentions draw as
  // their first (`n:A`), but some keep the suffix (a radar's second `title@2`).
  const elementAt = (offset: number) => {
    for (const id of doc.astAt(offset)) {
      for (const want of [id, id.replace(/@\d+$/, '')]) {
        const drawn = el.querySelector(`[data-ast="${CSS.escape(want)}"]`);
        if (drawn) return drawn;
      }
    }
  };
  elementAt(source.indexOf('Readers'))?.classList.add('selected');
}
void start();
```

The CodeMirror and Monaco packages above use the same service, so an editor built on them can pass its cursor offset straight to `astAt`.

### Double-click a label, retype it

`labelRangeOf(id)` gives the label an element draws, as the user would retype it: without its brackets, quotes or `:` separator. Select it, and typing replaces the label. It is `undefined` for an element drawn with its name, such as `B` in `A --> B`, because retyping a name would rename the element; use `rename` for that.

```ts
el.addEventListener('dblclick', (event) => {
  const id = (event.target as Element).closest('[data-ast]')?.getAttribute('data-ast');
  const label = id ? doc.labelRangeOf(id) : undefined;
  if (label) console.log(source.slice(label.start, label.end)); // ship, Write docs, Happy?
});
```

In an editor built on the CodeMirror or Monaco package, `selectLabel` does the selecting: `selectLabel(view, id)` in CodeMirror, `selectLabel(editor, service, id)` in Monaco.

### Edit the source from the AST

Because every range points into your text, an edit is a string splice. Renames come built in: `rename(offset, newName)` returns the edits for every mention.

```ts
const edits = doc.rename(source.indexOf('A['), 'Start');
// { edits: [{ range: { start: 15, end: 16 }, newText: 'Start' },
//           { range: { start: 52, end: 53 }, newText: 'Start' }] }
```

### Turn `data-ast` off

`data-ast` is on by default for every built-in diagram type. A diagram plugin that sets `leanParse: true` writes it only when an extension reads the AST; set `output.dataAst: true` to turn it on there. If you never map the diagram back to its source, turn it off for a smaller SVG:

```ts
mermaid.initialize({ output: { dataAst: false } });
```

::: warning
`output.dataAst` is a provisional name and may change before v13 is final.
:::
