---
description: 'How to add a new diagram type to Mermaid as a diagram package: detection, parser, layout, renderer, editor support, tests and documentation.'
---

# Adding a new diagram type

A diagram type in Mermaid is one package, `packages/diagram-<type>`. The package holds the detector, the parser, the model, the layout, the renderer and the editor support for that type. This guide takes you from an empty folder to a rendered diagram with tests.

The examples use a made-up type called `tally`, which draws one bar per `name: count` line. It is not in the repository. Replace `tally` with your type.

If you want to publish a diagram type from your own repository instead, read [Shipping it as a plugin outside this repository](#shipping-it-as-a-plugin-outside-this-repository) first.

## Before you start

1. **Agree the syntax first.** Open an issue in [mermaid-js/mermaid](https://github.com/mermaid-js/mermaid/issues) that shows the syntax you propose, with examples of text and a sketch of the drawing. Syntax is hard to change once people use it, so settle the header keyword, the statements and the names of config options before you write code. [Contributing](./contributing.md) describes the issue and pull request flow.
2. **Read a small package.** [`packages/diagram-info`](../../diagram-info) is the smallest: one statement and one line of text drawn. [`packages/diagram-pie`](../../diagram-pie) is small and has everything: config, theme variables, a layout folder and a renderer folder. [`packages/diagram-json`](../../diagram-json) is a type that Mermaid 12 does not have, so it shows a diagram written without an older implementation to match.
3. **Read [Architecture](./architecture.md)** for the pipeline that your package plugs into, and [Repository layout](./repo-layout.md) for where things are.
4. **Set up the checkout** as [Contributing](./contributing.md) describes. Use pnpm.

## The parts of a diagram package

Mermaid renders a text in stages: preprocess, detect, parse, layout, render. Each stage is a pure function of its inputs. Your package supplies four of them for its type.

```mermaid
flowchart TD
  text["Diagram text"] --> pre["preprocess (core)"]
  pre --> detect["detect: detect.ts"]
  detect --> parse["parse: lexer.ts and parser.ts"]
  parse -- "Model" --> layout["layout: layout.ts"]
  layout -- "Layout" --> render["render: render.ts"]
  render -- "SvgWriter" --> svg["SVG string"]
  ctx["RenderContext: config, theme, measurer, limits"] --> layout
  ctx --> render
  parse -- "AST, symbols, tokens" --> facet["language.ts"]
  facet --> editor["Editors: completion, highlighting, outline"]
```

| Part | Where | What it does |
| --- | --- | --- |
| Manifest | `package.json`, key `mermaid` | Names the plugin id, the type names it serves, the output formats and the entry points. The generators read it. |
| Workspace file | `workspace.yaml` | Tells the repository tools what else the package has: config defaults, grammar files, theme details. It is not published. |
| Detector | `src/parser/detect.ts` | Says whether a text is this type, from its first keyword. |
| Tokenizer and parser | `src/parser/` | Turn the text into the model, an AST, diagnostics, symbols and statement spans. |
| Model | `src/model.ts` | Plain data that describes the diagram: what the parser produces and the layout reads. |
| Layout | `src/layout.ts` or `src/layout/` | Measures text and computes every position and size. No drawing. |
| Renderer | `src/render.ts` or `src/render/` | Writes the SVG through the `SvgWriter` from the model and the layout. No measuring. |
| Plugin object | `src/plugin.ts` | A `DiagramPlugin` that ties the parts together. `src/index.ts` exports it. |
| Language facet | `src/language.ts`, `src/facet/` | A `LanguageFacet` for editors, exported from the `./language` subpath. It never imports the layout or the renderer. |
| Grammar file | `grammar/<type>.ebnf` | The written definition of the syntax. Highlighters, keyword docs and a reference parser for tests are generated from it. |
| Config schema | [`packages/core/schema/config.schema.yaml`](../../core/schema/config.schema.yaml) | The type's config section, if it has options. The defaults are generated into the package. |
| Theme variables | `src/theme/vocabulary.ts`, `src/theme/table.ts` | The type's own theme variables and their values per theme family. |
| Test support | `src/testing.ts` | What only tests read, exported from `./testing` inside the workspace and left out of the published package. |
| Text output | `src/ascii.ts` | Optional: the diagram as text, for `format: 'ascii'`. Loaded only when asked for. |

Large packages have the same parts with more files. [`packages/diagram-sequence`](../../diagram-sequence) and [`packages/diagram-flowchart`](../../diagram-flowchart) split the parser into rule modules and the renderer into several files, and add `labels.ts` and an `ascii/` folder.

## The steps

### 1. Create the package

Create `packages/diagram-tally/` with these files. Copy each from `packages/diagram-info` and change the names.

`package.json`, without the manifest for now:

```json
{
  "name": "@mermaid-js/diagram-tally",
  "description": "Tally diagram plugin for Mermaid: parser, layout and SVG renderer.",
  "type": "module",
  "sideEffects": false,
  "exports": {
    ".": {
      "mermaid-source": "./src/index.ts",
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    },
    "./language": {
      "mermaid-source": "./src/language.ts",
      "types": "./dist/language.d.ts",
      "default": "./dist/language.js"
    },
    "./testing": {
      "mermaid-source": "./src/testing.ts"
    }
  },
  "files": ["dist"],
  "scripts": {
    "build": "tsc -p tsconfig.build.json",
    "typecheck": "tsc -p tsconfig.json"
  },
  "peerDependencies": {
    "@mermaid-js/core": "workspace:*",
    "@mermaid-js/shared": "workspace:*"
  },
  "devDependencies": {
    "@mermaid-js/core": "workspace:^",
    "@mermaid-js/shared": "workspace:^"
  }
}
```

Copy `version`, `license`, `repository` and `engines` from the neighbouring package too. After the first commit, only the release tooling changes `version`.

The `mermaid-source` export condition is how packages in the workspace import each other's TypeScript sources directly, so tests and the type check need no build. Every published export must point at a top-level `src/*.ts` file, because the build compiles those files and what they import.

`tsconfig.json` and `tsconfig.build.json`: copy both unchanged from [`packages/diagram-pie`](../../diagram-pie).

`workspace.yaml`: start with one comment line. The repository tools count a `diagram-*` folder once it has this file, even before it has a manifest. You add keys to it in later steps:

```yaml
# How this package plugs into the shared workspace tools. Not published.
```

| Key in `workspace.yaml` | Meaning |
| --- | --- |
| `configDefaults: true` | Generate `src/generated/config-defaults.ts` for the package's config section. |
| `grammars:` | The grammar files of the package, one entry each. |
| `languageBundle: { renderer: [...] }` | The `src/` entries (`render.ts`, `layout.ts`, `plugin.ts`, `index.ts`) that the `./language` bundle must not reach. A test checks it. |
| `theme:` | Details for the theme tests, for example `dynamicReads`: variable names that the code builds at run time. |
| `release: { summary, install }` | The package's row in the generated table of published packages. |
| `credits:` | Licence credits, when the package contains code ported from another project. |

An unknown key is an error, so a typing mistake cannot silently drop the package from a tool.

Then run `pnpm install` so the workspace links the new package.

### 2. Detection

Detection decides which diagram type a text is. It looks at the first keyword of the diagram text, after the front matter, with comments and directives skipped.

Write the function in `src/parser/detect.ts`:

```ts
import { diagramStart, firstPartyDetects, preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';

const HEADER = /^\s*tally(?![\w-])/;

export function detectTally(src: string, pre: PreprocessResult = preprocess(src)): boolean {
  return firstPartyDetects(src, diagramStart(src, pre), pre)((text) => HEADER.test(text));
}
```

Then give the type a row in the detector table, `V12_DETECTORS` in [`tools/gen-config/src/registry.ts`](../../../tools/gen-config/src/registry.ts). A row is the type name, the source of the pattern and its flags:

```ts
['tally', '^\\s*tally(?![\\w-])', ''],
```

The rows are tried in order, so the order is part of the syntax. Most rows come from Mermaid 12 and keep its order, which gave the table its name. A new type goes at the end. Check that no earlier pattern matches your header, and end your pattern at a word boundary so that it does not match a longer keyword.

This row is one of the few edits to a shared file that a new type needs. [Edits outside your package](#edits-outside-your-package) lists all of them.

### 3. The tokenizer, the parser and the model

Follow [Writing the tokenizer and parser for a diagram type](./new-diagram-parser.md). It covers the token kinds, the tokenizer, the parser, diagnostics, error recovery and the grammar file, with the same `tally` example. Write and test the tokenizer before the parser.

At the end of that step you have:

- `grammar/tally.ebnf` and a `grammars:` entry in `workspace.yaml`
- `src/parser/tokens.ts`, `lexer.ts`, `ast.ts`, `parser.ts` and `detect.ts`, with specs
- `src/parser/index.ts`, which re-exports the public names of the folder
- `src/model.ts`

The model is plain data. `structuredClone(model)` must work, and nothing in it refers back to the parser. Give every drawn element the AST id of its statement, so the renderer can write it as `data-ast`. The `tally` model below includes the accessible title and description that every diagram supports (see [Accessibility](#accessibility-and-other-common-features)). The example in the parser guide leaves those two out to stay short; add their statements to the tokenizer and the parser as that section describes.

```ts
// src/model.ts
export interface TallyEntry {
  readonly name: string;
  readonly count: number;
  /** The AST id of the entry, written as `data-ast` by the renderer. */
  readonly ast: string;
}

export interface TallyModel {
  /** The front-matter `title`, when there is one. */
  readonly title?: string;
  readonly accTitle: string;
  readonly accDescr: string;
  readonly entries: readonly TallyEntry[];
}
```

### 4. Layout

The layout turns the model into numbers: where everything is and how large. It gets the model and the `RenderContext` and returns a layout type of your own. It measures text through `ctx.measurer`, never through the DOM, so the same code runs in a browser, in Node and in a worker.

A plugin declares one of two layout kinds:

- `layoutKind: 'custom'`: the package computes every position itself. Charts and diagrams with a fixed arrangement use this.
- `layoutKind: 'graph'`: the diagram is nodes and edges. The package measures the nodes, builds a `LayoutGraph` and calls `ctx.layout(graph)`, which runs the layout engine that the config names. [Writing a layout engine](./layout-makers-guide.md) describes the graph types. [`packages/diagram-json/src/layout/layout.ts`](../../diagram-json/src/layout/layout.ts) is a small example.

A custom layout for `tally`:

```ts
// src/layout.ts
import type { RenderContext } from '@mermaid-js/core';
import type { FontKey } from '@mermaid-js/core/text';
import type { TallyModel } from './model.ts';

export const TALLY_METRICS = { rowHeight: 28, gap: 12, unit: 16, fontSize: 16, padding: 8 } as const;

export interface TallyRow {
  readonly ast: string;
  readonly name: string;
  /** The top of the row. */
  readonly y: number;
  /** Where the bar starts, and how wide it is. */
  readonly barX: number;
  readonly barWidth: number;
}

export interface TallyLayout {
  readonly rows: readonly TallyRow[];
  readonly width: number;
  readonly height: number;
}

/** What the layout reads from the render context. */
export type TallyLayoutContext = Pick<RenderContext, 'measurer' | 'theme'>;

export function layoutTally(model: TallyModel, ctx: TallyLayoutContext): TallyLayout {
  const m = TALLY_METRICS;
  const font: FontKey = { family: ctx.theme.value('fontFamily'), size: m.fontSize, weight: 400 };
  // Text is measured through the context, never through the DOM.
  const names = Math.max(0, ...model.entries.map((e) => ctx.measurer.width(e.name, font, 0)));
  const barX = m.padding + names + m.gap;
  const rows = model.entries.map((e, i) => ({
    ast: e.ast,
    name: e.name,
    y: m.padding + i * m.rowHeight,
    barX,
    barWidth: e.count * m.unit,
  }));
  const widest = Math.max(0, ...rows.map((r) => r.barWidth));
  return {
    rows,
    width: barX + widest + m.padding,
    height: 2 * m.padding + rows.length * m.rowHeight,
  };
}
```

Declare with `Pick<RenderContext, …>` what the function reads from the context. A test can then pass a small object, and a reader sees the dependencies.

Keep the layout separate from the drawing. A layout that returns plain numbers can be tested with exact assertions on positions, and with invariants such as "no two boxes overlap" and "everything lies inside the bounds".

### 5. Renderer

The renderer writes the whole `<svg>` document through the `SvgWriter` it is given. It never builds markup from strings. The writer has `open(tag, attrs)`, `close()`, `leaf(tag, attrs)` and `text(content)`, plus `label`, `path` and `outline` for measured labels, path data and shape outlines.

```ts
// src/render.ts
import type { RenderContext } from '@mermaid-js/core';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { openSvgRoot } from '@mermaid-js/shared/svg/document';
import { TALLY_METRICS, type TallyLayout } from './layout.ts';
import type { TallyModel } from './model.ts';

/** What the renderer reads from the render context. */
export type TallyRenderContext = Pick<RenderContext, 'theme' | 'idPrefix' | 'version'>;

/** Writes the whole `<svg>` document. */
export function renderTally(
  model: TallyModel,
  layout: TallyLayout,
  ctx: TallyRenderContext,
  w: SvgWriter
): void {
  const m = TALLY_METRICS;
  // Read theme values before the root is opened, so the root declares them.
  const ink = ctx.theme.color('textColor');
  const bar = ctx.theme.color('tallyBarColor');
  openSvgRoot(w, ctx, {
    name: 'tally',
    viewBox: { width: layout.width, height: layout.height },
    maxWidth: true,
    title: model.accTitle,
    desc: model.accDescr,
    attrs: { 'font-family': ctx.theme.font(), 'font-size': m.fontSize },
  });
  for (const row of layout.rows) {
    w.open('g', { class: 'tally-row', 'data-ast': row.ast });
    w.open('text', {
      x: m.padding,
      y: row.y + m.rowHeight / 2,
      'dominant-baseline': 'central',
      fill: ink,
    });
    w.text(row.name);
    w.close();
    w.leaf('rect', {
      x: row.barX,
      y: row.y + 4,
      width: row.barWidth,
      height: m.rowHeight - 8,
      fill: bar,
    });
    w.close();
  }
  w.close();
}
```

`openSvgRoot` from `@mermaid-js/shared/svg/document` writes the root element the way every diagram has it: the integrator's render id (`ctx.rootId`, when one was given), the class `mermaid mermaid-<name>`, the view box, the size, the accessibility attributes, the title and description, and the theme's CSS variables.

Colours come from `ctx.theme`. `tallyBarColor` is a theme variable of this type; [Theme variables](#theme-variables) shows how to declare it.

### 6. The plugin object and the manifest

`src/plugin.ts` ties the parts together as a `DiagramPlugin<Model, Layout>`:

```ts
import type { DiagramParseContext, DiagramPlugin, RenderContext } from '@mermaid-js/core';
import { resolveLimits } from '@mermaid-js/core/limits';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { layoutTally, type TallyLayout } from './layout.ts';
import type { TallyModel } from './model.ts';
import { detectTally, parseTally, type TallyParseResult } from './parser/index.ts';
import { renderTally } from './render.ts';
import { theme } from './theme/table.ts';

export const tally = {
  id: 'tally',
  formats: ['svg'] as const,
  layoutKind: 'custom' as const,
  detector: (text: string): boolean => detectTally(text),
  parse: (text: string, ctx: DiagramParseContext): TallyParseResult =>
    parseTally(text, {
      preprocessed: ctx.preprocessed,
      maxNodes: (ctx.limits ?? resolveLimits(ctx.config)).maxNodes,
    }),
  theme,
  layout: (model: TallyModel, ctx: RenderContext): TallyLayout => layoutTally(model, ctx),
  render: (model: TallyModel, layout: TallyLayout, ctx: RenderContext, w: SvgWriter): void =>
    renderTally(model, layout, ctx, w),
} satisfies DiagramPlugin<TallyModel, TallyLayout>;
```

The members of `DiagramPlugin` ([`packages/core/src/pipeline/types.ts`](../../core/src/pipeline/types.ts)) that a small diagram uses:

| Member | Meaning |
| --- | --- |
| `id` | The plugin id. It is also the name of the config section, unless `configSection` names another. |
| `formats` | `['svg']`, or `['svg', 'ascii']` when the package has text output. |
| `layoutKind` | `'custom'` or `'graph'`. |
| `detector(text)` | Detection, for when the plugin object is registered directly. Keep it in agreement with the row in the detector table. |
| `parse(text, ctx)` | `text` is the whole source. `ctx` holds the resolved config, the preprocess result and the limits. It never throws. |
| `layout(model, ctx)` | Returns the layout. |
| `render(model, layout, ctx, w)` | Writes the whole SVG document to `w`. |
| `configDefaults` | The defaults of the config section, generated from the schema. |
| `theme` | The type's own theme variables. |
| `labels(model)` | Every label text as written. Extension plugins that load an engine for a delimiter, such as maths, scan these. |

`src/index.ts` exports the plugin object and the public functions and types:

```ts
export { tally } from './plugin.ts';
export { detectTally, parseTally } from './parser/index.ts';
export type * from './parser/index.ts';
export type { TallyModel, TallyEntry } from './model.ts';
export { layoutTally } from './layout.ts';
export type { TallyLayout } from './layout.ts';
export { renderTally } from './render.ts';
```

Now add the manifest to `package.json`. Add it only when the plugin object exists, because the manifest makes the registry load the package:

```json
"mermaid": {
  "plugin": "diagram",
  "id": "tally",
  "types": ["tally"],
  "formats": ["svg"],
  "export": "tally",
  "language": "./dist/language.js"
}
```

| Manifest key | Meaning |
| --- | --- |
| `plugin` | `"diagram"`. |
| `id` | The plugin id, the same as `id` on the plugin object. |
| `types` | The type names this package serves. Each one must be a row of the detector table. |
| `formats` | The output formats, readable without loading the package. |
| `export` | The named export of the package entry that holds the plugin object. |
| `language` | The built file of the language facet. Leave it out until step 7 is done. |
| `ascii` | The built file of the text-output entry, when `formats` has `ascii`. |
| `section` | The config section, when it is not `id`. |

Run `pnpm regen` and commit what it writes. The type is now registered, and this renders it:

```ts
import { createMermaid } from 'mermaid';

const { svg, diagramType } = await createMermaid().render('t1', 'tally\n  apples: 3\n  pears: 5');
```

Add a first fixture, `e2e/diagrams/tally/pr-check/basic.mmd`, and start `pnpm dev` to see it in the diagram explorer.

### 7. Editor support: the language facet {#editor-support-the-language-facet}

Every diagram package exports a `LanguageFacet` under the name `language` from its `./language` subpath. The language service loads it for diagnostics, highlighting, completion, hover, folding, the outline, go to definition and rename. The facet is built from what the parser returns. Code reachable from it must not import the layout, the renderer, `plugin.ts` or `index.ts`, so that an editor loads the parser without the drawing code. The lint rule `mermaid/import-boundaries` and a bundle test enforce this.

```ts
// src/language.ts
import type { LanguageFacet } from '@mermaid-js/core/parser-kit';
import { tallyCompletions } from './facet/completions.ts';
import { tallyHover } from './facet/hover.ts';
import { tallyCategories } from './generated/categories.ts';
import { parseTally } from './parser/index.ts';
import type { TallyDocument } from './parser/index.ts';

export { tallyCategories } from './generated/categories.ts';
export { tallyDocs } from './generated/docs.ts';
export { detectTally, parseTally } from './parser/index.ts';
export type * from './parser/index.ts';

export const tallyLanguage: LanguageFacet<TallyDocument> = {
  id: 'tally',
  parse: (text, options) => parseTally(text, options),
  categories: tallyCategories,
  namespaces: [['entry']],
  isValidId: (name) =>
    /^[A-Za-z]\w*$/.test(name)
      ? undefined
      : 'An entry name is letters, digits and `_`, starting with a letter.',
  completions: tallyCompletions,
  hover: tallyHover,
};

/** The facet under the fixed name the language service imports. */
export { tallyLanguage as language };
```

| Member | Meaning |
| --- | --- |
| `parse` | Parses the whole document with tokens kept, and with a completion probe when `options.probe` is set. It never throws. |
| `categories` | The highlight category of each token kind. Generated from the grammar file by `pnpm gen:grammar`; never written by hand. |
| `namespaces` | The symbol kinds that share one set of names. A rename covers every kind in the group. |
| `isValidId` | `undefined` when a name is valid for a rename, else the reason it is not. |
| `completions(probe, doc)` | Completion items at the cursor, from the token kinds the parser would accept there. |
| `hover(at, doc)` | The hover text for a token or a symbol. Keyword texts come from the generated `src/generated/docs.ts`. |

`completions` and `hover` are required. `@mermaid-js/shared/parser/facet` has helpers for both (`keywordCompletions`, `completionPlace`, `keywordHover`). [`packages/diagram-info/src/facet/`](../../diagram-info/src/facet) shows the smallest use of them: a list of keyword items, each tied to a token kind, filtered by what the probe says the parser expects.

Then:

1. List the renderer-side entries under `languageBundle.renderer` in `workspace.yaml` (for `tally`: `render.ts`, `layout.ts`, `plugin.ts`, `index.ts`).
2. Add `"language": "./dist/language.js"` to the manifest.
3. Add two documents beside the grammar file: `grammar/tally.sample.mmd`, a short one whose first word is the header, and `grammar/tally.agree.mmd`, a longer one with something that folds. The editor adapters' tests read them.
4. Run `pnpm regen`. It adds the facet to the language service's table and builds the highlighters for the CodeMirror and Monaco adapters.
5. Add the golden files that the language service requires for every type with a facet (see [Tests](#tests)).

[What editor support needs from the parser](./new-diagram-parser.md#what-editor-support-needs-from-the-parser) lists what the parser must record for each feature.

## How the registry finds the type

Nothing lists the diagram packages by hand. The tools find every `packages/diagram-*` folder, read its manifest and its `workspace.yaml`, and generate the files that register it.

`pnpm regen` runs every generator in order. You can also run one alone:

| Command | Reads | Writes |
| --- | --- | --- |
| `pnpm gen:registry` | The manifests and the detector table | `packages/mermaid/src/generated/registry.gen.ts` (types in detection order, each with a lazy `import()` of its package), `detectors.gen.ts`, the language service's `facets.gen.ts`, and the list of built-in ids for `@mermaid-js/plugin-autoload` |
| `pnpm gen:config` | `packages/core/schema/config.schema.yaml` | The config types, defaults and key tree in `packages/core/src/config/generated/`, each package's `src/generated/config-defaults.ts`, and the configuration reference |
| `pnpm gen:theme` | Each package's `src/theme/vocabulary.ts` | `src/theme/generated/variables.ts` in the package, and the theme variable reference |
| `pnpm gen:grammar` | Each package's `grammar/*.ebnf` | `src/generated/categories.ts` and `docs.ts`, the highlighters in `grammar/generated/`, and the syntax reference page |

`pnpm regen` also adds `@mermaid-js/diagram-<type>` to the `package.json` files of the packages that depend on every diagram (`mermaid`, the language service and server, `packages/conformance`, `packages/bench`), runs `pnpm install`, and builds the editor adapters' highlighter files.

Run `pnpm regen` after you change any of these:

- a manifest (the `mermaid` key of a `package.json`) or a `workspace.yaml`
- the detector table
- the config schema
- a `src/theme/vocabulary.ts`
- a grammar file or a token-kind object

Generated files are committed. They are in `generated/` folders or end in `.gen.ts`, and each starts with a comment that names its generator. Never edit one by hand: change the source and run the generator. On a merge conflict in a generated file, take either side and run `pnpm regen`. CI fails when a generated file does not match its source.

### Edits outside your package

A new type adds files. It also needs these few edits to shared files, each one row:

| File | Edit |
| --- | --- |
| [`tools/gen-config/src/registry.ts`](../../../tools/gen-config/src/registry.ts) | The type's row in `V12_DETECTORS` (step 2). Without it `pnpm gen:registry` stops with `type "tally" is not a v12 diagram type`. |
| [`packages/core/schema/config.schema.yaml`](../../core/schema/config.schema.yaml) | The config section, when the type has options. |
| [`packages/dev/src/fixture-discovery.ts`](../../dev/src/fixture-discovery.ts) | The fixture folder's row in `FIXTURE_FOLDER_TYPES`: which types the folder `e2e/diagrams/<folder>` holds. |
| [`packages/conformance/src/detection-cases.ts`](../../conformance/src/detection-cases.ts) | The header in `HEADERS`, and the type in `CAPTURE_OF` and `NO_V12_ORACLE`, which lists the types that Mermaid 12 does not have. |
| [`packages/conformance/src/registered-diagrams.spec.ts`](../../conformance/src/registered-diagrams.spec.ts) | The type in `V13_ONLY`, for the same reason. |

A test fails when one of these rows is missing. If another shared list seems to need your type, ask in the issue before you add it: most of them are generated.

## Rules a diagram package must keep

Lint, the type check or a test enforces most of these. Each has a reason.

| Rule | Reason |
| --- | --- |
| Import only `@mermaid-js/core` and `@mermaid-js/shared` subpaths. Never import another `diagram-*` package, and never `mermaid`. Relative imports stay inside the package. (`mermaid/import-boundaries`) | Each diagram type loads on its own, when a text of that type is rendered. An import of another diagram would load both for either one. |
| No DOM: no `document`, no `window`, no other browser global, and no `node:` module. | The same code renders in a browser, in Node, in a worker and on a server, and gives the same output. Tests run in plain Node with no DOM shim. |
| No clock: never `Date.now()` or `new Date()` without arguments. Use `ctx.now`. | A render is a pure function of its inputs. The same text and options give the same SVG, which is what makes snapshot tests and caching possible. |
| No global config. The config arrives as `ctx.config`. (`mermaid/no-global-config`) | Two Mermaid instances on one page can have different configs, and a render cannot be changed by a call made elsewhere. |
| No `console`. Report a problem in the text as a diagnostic, and a problem during layout or render with `ctx.warn`. | The caller gets every problem as data, with a code and a position, and decides what to show. |
| No module state: no top-level `let` or `var`. (`mermaid/no-module-state`) | State at module level survives between renders and between instances, so one diagram could change the next. |
| SVG only through the `SvgWriter`. Never build markup from strings. | The writer escapes text, and allows only known tags and attributes. Diagram text is untrusted input, and this is what keeps the output inert. |
| No casts to the writer's checked value types such as `SafeValue`, `SafeColor` or `Paint`. Use the checks: `checkColor`, `checkStyle`, `px`, `translate`. (`mermaid/no-brand-cast`) | The writer emits those values unescaped. Only a check may produce one. |
| Never test the theme name or `look`. Read theme variables. | Every difference between themes is a theme variable. A new theme then works with every diagram, and a user's `themeVariables` take effect everywhere. |
| Do not copy code between diagram packages. A helper that a second type needs moves to `packages/shared`, and both import it. Where the copies would differ, the difference is a parameter. | One fix reaches every user of the helper. `shared` is loaded only with a diagram that uses it, so it costs nothing on other pages. |
| The language side (`src/language.ts`, `src/facet/`, `src/parser/`) never imports the render side. | An editor loads the parser without the layout and the renderer. |
| No nested quantifiers in regular expressions. (`mermaid/no-nested-quantifier`) | Such a pattern can take exponential time on crafted input. See [Performance and safety rules](./new-diagram-parser.md#performance-and-safety-rules). |

Lint also forbids TypeScript enums (use a union type or an `as const` object) and requires `import type` for imports that are only types.

A `shared` subpath is one file, or one family of files that always load together. Import the subpath (`@mermaid-js/shared/svg/document`); there is no root entry. [`packages/shared/README.md`](../../shared/README.md) lists what is there. Look before you write a helper.

**Size and speed.** CI measures the compressed size of what a page downloads for Mermaid's core and for one rendered diagram, and it measures render speed against stored results. Both have limits, and a pull request that goes over one fails. A diagram package is loaded only when its type is rendered, so code in your package costs nothing on pages without your diagram. Code that you add to `core` is downloaded by every page. Keep type-specific code in the package, and do not loosen a limit to make a change pass: report the number instead.

**Dependencies.** A diagram package has no runtime dependencies beyond `core` and `shared`. `pnpm check:deps` and `pnpm check:licenses` check what a published package depends on. Ask in the issue before you add one.

## Config and theme variables

### Config

A type's options are one section of the Mermaid config, named after the plugin `id`. The schema is the single source: [`packages/core/schema/config.schema.yaml`](../../core/schema/config.schema.yaml).

1. Add the section to the schema: a property under the top-level `properties:` that refers to a definition under `$defs:`. Every key carries an `x-mermaid` annotation with its status. Copy the entry of a small type, such as `pie` and `PieDiagramConfig`, and change it.
2. Set `configDefaults: true` in the package's `workspace.yaml`.
3. Run `pnpm gen:config`. It writes the section's TypeScript type into core and `src/generated/config-defaults.ts` into your package.
4. Put the defaults on the plugin object:

   ```ts
   import { tallyConfigDefaults } from './generated/config-defaults.ts';

   export const tally = {
     // …
     configDefaults: tallyConfigDefaults as Readonly<Record<string, unknown>>,
   } satisfies DiagramPlugin<TallyModel, TallyLayout>;
   ```

5. Read the options from the context in the layout or the renderer: `ctx.config.tally`. The config is already resolved from the page's `initialize` call, the front matter and the directives, and it is frozen.

`@mermaid-js/shared/config/readers` has readers for numbers, lengths and `useMaxWidth`. Validate a value where you read it: an option can hold anything a user typed. A bad value is a warning through `ctx.warn` and the default, never an exception.

### Theme variables

Colours, text sizes and stroke widths are theme variables. A diagram reads the shared ones (`textColor`, `fontFamily`, the series colours) and declares its own for what only it draws.

1. List the type's own variables in `src/theme/vocabulary.ts`. Each has a short private alias, a kind and the types that read it:

   ```ts
   import type { DiagramThemeVarDef } from '@mermaid-js/core/theme';

   export const THEME_VARIABLES: Readonly<Record<string, DiagramThemeVarDef>> = {
     tallyBarColor: { alias: 'tbc', kind: 'color', usedBy: ['tally'] },
   };
   ```

2. Run `pnpm gen:theme`. It writes `src/theme/generated/variables.ts`.
3. Give the variables their values in `src/theme/table.ts`, as rules over the shared variables:

   ```ts
   import type { DiagramThemeTable } from '@mermaid-js/core/theme';
   import { THEME_VARIABLE_TABLE } from './generated/variables.ts';

   export const theme: DiagramThemeTable = {
     vars: THEME_VARIABLE_TABLE,
     rules: { light: { tallyBarColor: 'seriesColorArray0' } },
   };
   ```

   A table is keyed by theme traits, never by a theme name: `rules.light`, `rules.dark`, and `families` for the theme families `classic`, `redux`, `indigo` and `neo`. [`packages/diagram-pie/src/theme/table.ts`](../../diagram-pie/src/theme/table.ts) shows literal sizes per family.

4. Set `theme` on the plugin object (step 6 already does).
5. Read the values in the layout and the renderer: `ctx.theme.color(name)`, `ctx.theme.number(name)`, `ctx.theme.length(name)`, `ctx.theme.value(name)` and `ctx.theme.font()`.

A user overrides a variable with `themeVariables` in the config, or with the CSS variable `--mermaid-<name>` on the page. Both work because the renderer asks the theme and never writes a colour of its own.

The tools find which shared variables a package reads by scanning its sources for the names. If the code builds a name at run time, such as `` `pie${n}` ``, list the names under `theme.dynamicReads` in `workspace.yaml`.

Font settings are the same for every diagram type. Do not give a type its own default font: read `fontFamily`.

## Accessibility and other common features

Every diagram supports the following. Users expect them to work the same way in each type.

**Accessible title and description.** The statements are `accTitle: …`, `accDescr: …` on one line, and `accDescr { … }` over several lines. The model carries them as `accTitle` and `accDescr`, and the renderer passes them to `openSvgRoot` as `title` and `desc`. `openSvgRoot` then writes `role="img"`, `aria-roledescription`, a `<title>` and a `<desc>` with ids, and `aria-labelledby` and `aria-describedby` that point at them. A blank value writes nothing.

In the tokenizer, each statement is one token from the keyword to the end of the line (or to the closing `}`). `accTitleValue` and `accDescrValue` in `@mermaid-js/shared/parser/common-values` turn the token's text into the value, with the same trimming in every diagram. [`packages/diagram-json/src/parser/lexer.ts`](../../diagram-json/src/parser/lexer.ts) shows the tokens.

**The front-matter title.** `title:` in the front matter is in `pre.frontMatter?.title`. Put it in the model. A type that draws a title above the diagram uses `placeTitle` from `@mermaid-js/shared/svg/document`, so the title has the same font and position rules everywhere.

**Comments, directives and front matter.** `%% …` comments and `%%{ … }%%` directives may stand on any line. The tokenizer emits them as trivia tokens and the parser skips them. Core reads the front matter and the directives before your parser runs; you never parse config yourself.

**`data-ast` and editable labels on drawn elements.** Write the AST id of a statement on the element drawn for it, and populate `labelRange` (plus `labelTextRange` when wrapped in quotes or Markdown delimiters, and `labelSource` when a later mention provides the rendered label) on AST nodes with an editable display label via `labelRanges` and `setLabel` from `@mermaid-js/core/parser-kit`. Editors and live views use `data-ast` together with `DocumentSnapshot.labelOf(id)` to select or edit a shape's label directly in code.

**`useMaxWidth`.** The option decides whether the SVG scales to its container. Pass it to `openSvgRoot` as `maxWidth`.

**Ids.** Every `id` attribute in the output starts with `ctx.idPrefix`, so two diagrams on one page never share an id.

**Limits.** The page that renders a diagram can cap the number of nodes and edges and the nesting depth. The parser enforces the caps with `checkLimit` and `checkDepth` from `@mermaid-js/core/limits` and reports a breach as an error.

**Labels.** Lay out label text with core's label layout (`layoutLabel` in `@mermaid-js/core/text`) and draw it with `w.label`. Line breaks, Markdown, entities and icons then work in your labels as they do elsewhere. Return the label texts from `labels(model)` on the plugin object.

**The hand-drawn look.** Draw each shape outline with `w.outline(role, tag, attrs)` instead of `w.leaf`. It writes the same element, unless the hand-drawn plugin is active, which then draws the outline its own way. Your renderer does not test for the look. Add `e2e/diagrams/<type>/hand-drawn.txt` whose first line is `sketched` or `unsketched`; the hand-drawn tests read it to know whether outlines of this type are sketched.

**Warnings.** Something that could not be drawn as asked, but did not stop the render, is a warning: `ctx.warn({ code, message })`. It reaches the caller in the render result.

## Tests

[Testing](./testing.md) describes the test setup in detail. A new type needs these:

| Test | Where | What it checks |
| --- | --- | --- |
| Tokenizer and parser specs | `src/parser/*.spec.ts` | Tokens, the model, diagnostics and recovery. See [the parser guide](./new-diagram-parser.md#testing-a-tokenizer-and-a-parser). |
| Layout specs | `src/layout.spec.ts` | Positions and sizes as numbers, and invariants: nothing overlaps, everything is inside the bounds, no value is `NaN`. |
| Render specs | `src/render.spec.ts` | Elements, classes, attributes, `data-ast`, the title and description, warnings, and `assertInert(svg)`. |
| Public API spec | `packages/mermaid/src/tally.spec.ts` | `createMermaid().render()` detects the type and draws it, and an invalid text is rejected with an error. |
| Fixtures | `e2e/diagrams/tally/<tier>/*.mmd` | One diagram per file. Every fixture is rendered by the corpus tests and photographed by the visual tests. |
| Grammar agreement | `packages/conformance/src/tally/grammar/` | The parser and the grammar file accept the same texts. |
| Highlighting agreement | `tools/gen-grammar/src/tally-agreement.spec.ts` | The token categories and the three generated highlighters agree. |
| Language goldens | `packages/language-service/goldens/tally/<feature>/` | One or more cases for each of: `diagnostics`, `definition`, `references`, `rename`, `astAt`, `labelOf`, `folding`, `semanticTokens`, `completions`, `hover`. |

Render specs use a harness that runs the plugin's own `parse`, `layout` and `render` with a real config, theme and writer, and also returns the model and the layout:

```ts
// src/render/harness.ts, exported from src/testing.ts
import { createRenderHarness } from '@mermaid-js/shared/testing/render-harness';
import { tally } from '../plugin.ts';

export const renderTallyForTest = createRenderHarness(tally);
```

```ts
// a render spec
import { assertInert } from '@mermaid-js/core/svg';
import { expect, it } from 'vitest';
import { renderTallyForTest } from './harness.ts';

it('draws one row per entry', async () => {
  const { svg, layout, warnings } = await renderTallyForTest('tally\n  apples: 3\n  pears: 5');
  expect(svg).toContain('class="mermaid mermaid-tally"');
  expect(svg.match(/<g class="tally-row"/g)).toHaveLength(2);
  expect(layout.rows.map((r) => r.barWidth)).toEqual([48, 80]);
  expect(warnings).toEqual([]);
  assertInert(svg);
});
```

Keep test support out of the published entries: import it only from specs and from `src/testing.ts`.

Rules for the tests:

- Assert numbers, attributes and warnings in specs. Use a screenshot only for what a picture shows.
- Put diagram sources in `.mmd` fixtures, not in arrays of strings inside a spec.
- Fixtures live in tier folders. `pr-check` and `baseline` are the tiers that pull requests are compared on; `nightly-check` and `visual-check` are photographed by the nightly run. Every fixture costs time on each later run, so start with a few in `pr-check` that together show each feature once.
- The CodeMirror adapter keeps a snapshot of the highlighted sample document. Write it with `pnpm vitest run packages/language-service-codemirror -u` (it writes `src/__highlights__/tally.txt`) and review it.
- A language golden is a `.mmd` file with the cursor marked by `|`. Write the expected `.out` files with `pnpm vitest run packages/language-service/src/goldens.spec.ts -u`, then read every line of them: the first run writes whatever the service says.
- Tests that measure time assert ratios, never absolute times.

While you work, run the checks for your package only. They take well under a minute:

```bash
pnpm vitest run packages/diagram-tally            # the package's specs
pnpm vitest run packages/conformance/src/tally    # conformance for the type
pnpm --filter @mermaid-js/diagram-tally typecheck
pnpm --filter @mermaid-js/conformance typecheck
pnpm eslint --quiet packages/diagram-tally packages/conformance/src/tally
pnpm prettier --check packages/diagram-tally
```

Before you open the pull request, run the full gate once: `pnpm check`. It adds the specs that cover every type at once, the dependency checks and the check that generated files are up to date. CI runs the same gate.

## Documentation and a changeset

- **Syntax page.** Add `packages/docs/syntax/tally.md` for users: what the diagram is for, a first example, then each statement with an example, the config options and the theme variables. Use fenced `mermaid` code blocks for the examples.
- **Package README.** `packages/diagram-tally/README.md`: one paragraph on what the package is, and how to use it with `@mermaid-js/mermaid-base`. Copy the README of `packages/diagram-info`.
- **Grammar comments.** The `(** … *)` comments in the grammar file become the hover texts in editors and the syntax reference. Write them for users.
- **Changeset.** Every pull request that changes a published package adds a changeset. Run `pnpm changeset`, select the new package and every other published package you changed (`mermaid` gains the type, so select it too), choose `patch`, and write one line for users that says what they can now do. Never edit a `version` field or a `CHANGELOG.md` by hand.

Open the pull request against the `develop` branch, as a draft while you work on it. In the description, link the issue where the syntax was agreed, and name the fixtures that show the diagram.

## Shipping it as a plugin outside this repository

A diagram type does not have to live in this repository. The same `DiagramPlugin` object, built against the published `@mermaid-js/core`, can ship as your own npm package and be registered by the page that uses it. You then choose your own release schedule, and none of the generated tables or shared files above apply.

[The plugin makers' guide](./plugin-makers-guide.md) describes that route. The parser guide applies unchanged: [Writing the tokenizer and parser for a diagram type](./new-diagram-parser.md).
