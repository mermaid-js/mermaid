---
description: 'Which folder is what in the Mermaid repository: the top-level folders, the package families, what a diagram package contains, the tools and the end-to-end tests.'
---

# Repository layout

This page says where each thing lives in the Mermaid repository. Read it when you have cloned the repository and need to find the code for a diagram type, a test, a generator or a check. How the pieces work together is explained in [Architecture](./architecture.md).

The repository is a [pnpm](https://pnpm.io) workspace. Every package is a folder under `packages/`. The file `pnpm-workspace.yaml` lists the workspace members, which are the packages, the tools in `tools/` and the example projects of the language packages. It also holds the pnpm settings.

## Top level

| Path | What it holds |
| --- | --- |
| [`packages/`](../../) | All source code and the user documentation. One folder per package. See [Package families](#package-families). |
| [`tools/`](../../../tools) | Scripts and generators that run at development time and in CI. Nothing here is published to npm. See [Tools](#tools). |
| [`e2e/`](../../../e2e) | The [Playwright](https://playwright.dev) tests that run in a browser, and the `.mmd` diagram fixtures that many tests share. See [End-to-end tests](#end-to-end-tests). |
| [`dev-diagrams/`](../../../dev-diagrams) | Diagram files for manual work. The dev server (`pnpm dev`) shows them in its diagram explorer next to the fixtures in `e2e/diagrams/`. The benchmark reads the large diagrams in `dev-diagrams/performance/`. |
| [`.changeset/`](../../../.changeset) | One Markdown file per change that has not been released yet, written with `pnpm changeset`. [Changesets](https://github.com/changesets/changesets) turns them into version numbers and changelogs. |
| [`.github/`](../../../.github) | The CI workflows (`workflows/`), the issue templates and the pull request template. |
| [`.agents/skills/`](../../../.agents/skills), [`.claude/skills/`](../../../.claude/skills) | Shared agent skills such as [`review-pr`](../../../.agents/skills/review-pr/SKILL.md) and [`migrate-pr-v13`](../../../.agents/skills/migrate-pr-v13/SKILL.md). `.agents/skills/` is the cross-agent source of truth; `.claude/skills/` exposes skills for Claude Code. See [AI agent guide and skills](./contributing.md#ai-agent-guide-and-skills). |
| [`.husky/`](../../../.husky) | The git hooks. `pre-commit` formats and lints the staged files (`.lintstagedrc.mjs`). `pre-push` runs the checks in `tools/pre-push/`. |
| [`.cspell/`](../../../.cspell), `cspell.config.yaml` | The spell checker's configuration and word lists. Add a new technical term to one of the lists. |
| [`patches/`](../../../patches) | Patches that pnpm applies to third-party dependencies at install time. `pnpm-workspace.yaml` names each one. |
| [`img/`](../../../img) | Images that the root `README.md` shows. |
| `v13/` and `docs/agents/` | The maintainers' working notes: design documents, decision records and process notes. They are not part of the published documentation. The guides in `packages/docs/community/` say what a contributor needs to know. |
| `package.json` | The root scripts: `pnpm dev`, `pnpm test`, `pnpm check`, `pnpm e2e`, `pnpm regen` and the smaller checks they are built from. |
| `eslint.config.js`, `eslint-suppressions.json` | The lint rules. The suppressions file lists older code that breaks a newer rule. New code must not add entries to it. |
| `vitest.config.ts` | The unit test configuration. Unit tests are `*.spec.ts` files beside the source. |
| `playwright.config.ts` | The browser test configuration for `e2e/`. |
| `tsconfig.json` | The TypeScript settings that every package extends. |
| `.prettierrc.json`, `.prettierignore`, `.editorconfig` | Formatting. |
| `knip.json`, `.fallowrc.json`, `.fallowrc.pr.json`, `.fallow-baseline/` | Configuration for the checks that find unused code, duplicated code and overly complex functions. |
| `.node-version`, `.npmrc`, `pnpm-lock.yaml`, `renovate.json` | The Node version that CI uses, the npm registry, the lockfile and the dependency update bot's settings. |
| [`AGENTS.md`](../../../AGENTS.md), [`CLAUDE.md`](../../../CLAUDE.md) | The repository guide for AI coding agents (layout, architecture rules, checks, visual tests, skills and pull request conventions). `CLAUDE.md` points to `AGENTS.md`. |
| `README.md`, `README.zh-CN.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `LICENSE`, `CITATION.cff`, `FUNDING.json` | The project's front page and its policies. |

## Package families

The packages fall into a few families. The names are the folder names under `packages/`.

```mermaid
flowchart LR
  packages["packages/"] --> runtime["Rendering"]
  packages --> optional["Optional, loaded on demand"]
  packages --> editor["Editor tooling"]
  packages --> private["Private, not published"]
  packages --> examples["examples"]
  runtime --> core["core"]
  runtime --> shared["shared"]
  runtime --> diagrams["diagram-*"]
  runtime --> base["mermaid-base"]
  runtime --> mermaid["mermaid"]
  runtime --> max["mermaid-max"]
  optional --> plugins["plugin-*"]
  optional --> layouts["layout-elk, layout-grid, layout-tidy-tree, layout-tala"]
  editor --> ls["language-service"]
  editor --> lsp["language-server"]
  editor --> adapters["language-service-codemirror, language-service-monaco"]
  private --> conformance["conformance"]
  private --> bench["bench"]
  private --> dev["dev"]
  private --> docs["docs"]
```

A package is published to npm unless its `package.json` says `"private": true`. Published packages are named `@mermaid-js/<folder>`, except `packages/mermaid`, which is published as `mermaid`.

### core

[`packages/core`](../../core) is `@mermaid-js/core`. It is published. It holds everything that every diagram type needs and that must be present before a diagram package loads. Each folder in `packages/core/src/` is one area:

| Folder | What it holds |
| --- | --- |
| `preprocess/` | Finds and reads the front matter and the `%%{init}%%` directives of a diagram text. |
| `config/` | The config types and defaults, and the function that merges all config sources into one frozen object. The files in `config/generated/` are generated from `packages/core/schema/config.schema.yaml`. |
| `parser-kit/` | The building blocks for hand-written lexers and parsers: tokens, source positions, diagnostics, error recovery, the AST node type and the result types. |
| `text/` | Text measurement and label layout: the `Measurer` interface, the font tables, line wrapping and Markdown in labels. |
| `layout/` | The layout contract for graph diagrams (`LayoutGraph`, `LayoutModel`) and the layout engines that ship with Mermaid: `layered/`, `tree/`, `compass/`, `swimlane/`. |
| `svg/` | The `SvgWriter`, the list of allowed elements and attributes, escaping, and the checks for colours, URLs and styles. |
| `theme/` | The theme variables, the rules that derive one colour from another, and one file per theme in `theme/specs/`. |
| `ascii/` | The drawing kit for text output in character cells. |
| `pipeline/` | The contract between the pipeline and its plugins (`DiagramPlugin`, `RenderContext`, the extension hooks), the error types and the function that runs layout and render. |
| `limits/` | The limits on input size, node count and output size. |
| `timing/` | The hooks that the benchmark uses to time each stage. |

Core imports nothing outside itself and has no runtime dependencies.

### shared

[`packages/shared`](../../shared) is `@mermaid-js/shared`. It is published. It holds code that several diagram packages use and that core does not need: lexer and parser bases, node shapes, edge drawing, arrowheads and layout helpers. A page loads a file from `shared` only together with a diagram that imports it.

The package has no root entry. A diagram package imports one subpath, for example `@mermaid-js/shared/shapes/basic`. The table of subpaths is in the package's [`README.md`](../../shared/README.md).

### mermaid

[`packages/mermaid`](../../mermaid) is the `mermaid` package that users install. It is published. It holds:

- the public entry (`src/index.ts`), which exports the API (`render`, `parse`, `initialize`, `run` and the others) with every first-party diagram type registered;
- the command line tool (`src/cli.ts`, the `mermaid` bin);
- the script that builds the bundle for CDN use (`scripts/cdn-build.ts`);
- `size-budget.json`, the bundle size limits that CI enforces.

Many `*.spec.ts` files in `packages/mermaid/src/` test a diagram type or a feature through the public API.

### mermaid-base

[`packages/mermaid-base`](../../mermaid-base) is `@mermaid-js/mermaid-base`, published. It is the same API without any diagram package as a dependency, so an application installs only the `@mermaid-js/diagram-*` packages it needs. The code behind the public API lives here:

- the API itself, in `src/api.ts`, with `src/prepare.ts` and `src/draw.ts`;
- the registry (`src/registry.ts`), which detects the type of a text and loads the diagram package on first use;
- the DOM adapter (`src/dom.ts`), which finds diagram elements in a page and inserts the SVG;
- the browser text measurer (`src/measurer.ts`).

### mermaid-max

[`packages/mermaid-max`](../../mermaid-max) is `@mermaid-js/mermaid-max`, published: `mermaid` with every browser-compatible first-party plugin and layout pre-registered as lazy loaders.

### examples

[`packages/examples`](../../examples) is `@mermaid-js/examples`, published. It holds example texts for most diagram types, which tools such as [mermaid.live](https://mermaid.live) offer to users as a starting point. The documentation site reads it as well.

### The `diagram-*` family

There is one package per diagram type, named `@mermaid-js/diagram-<type>`. All of them are published. The types are: agentflow, architecture, block, c4, class, cynefin, er, eventmodeling, flowchart, gantt, gitgraph, info, ishikawa, journey, json, kanban, mindmap, packet, pie, quadrant, radar, railroad, requirement, sankey, sequence, state, timeline, treemap, treeview, usecase, venn, wardley, xychart, zenuml.

A diagram package contains the parser, the model, the layout and the renderer of its type. It imports only `@mermaid-js/core` and `@mermaid-js/shared`, and never another diagram package.

[`packages/diagram-pie`](../../diagram-pie) is a small, complete example:

| Path | What it holds |
| --- | --- |
| `package.json` | The package's entries (`exports`) and the `mermaid` key, the manifest. The manifest names the plugin id, the diagram types it draws, its output formats and its entries. The registry of first-party types is generated from these manifests. |
| `workspace.yaml` | What the workspace tools need to know about the package: which generators run for it and what its `./language` entry must not import. It is not published. |
| `grammar/pie.ebnf` | The grammar of the diagram's syntax, as a reference. The parser in `src/parser/` is written by hand and must accept the same texts. `grammar/pie.sample.mmd` and `grammar/pie.agree.mmd` are example texts that the grammar tests use. `grammar/generated/` holds the editor highlighting grammars that `pnpm regen` builds from the `.ebnf` file. |
| `src/index.ts` | The main entry. It exports the plugin object and the package's public functions and types. |
| `src/plugin.ts` | The plugin object, a `DiagramPlugin`. It connects the detector, `parse`, `layout` and `render` to the pipeline. |
| `src/parser/` | The lexer (`lexer.ts`, `tokens.ts`), the parser (`parser.ts`), the AST types (`ast.ts`), the step from AST to model (`convert.ts`) and the detector (`detect.ts`). |
| `src/model.ts` | The model: the plain data that the parser produces and the layout reads. |
| `src/layout/` | The layout. It measures text and computes every position and size. `invariants.ts` holds checks that tests run on every layout, for example that no box is outside the drawing. |
| `src/render/` | The renderer. It writes the SVG through the `SvgWriter`. |
| `src/theme/` | The theme variables that only this diagram type has. |
| `src/language.ts`, `src/facet/` | The `./language` entry: the parser plus completion and hover data for editors. Code here never imports the layout or the renderer, so an editor does not load them. |
| `src/labels.ts` | Lists every label text of a model, so that a plugin such as math can see whether the diagram needs it. |
| `src/testing.ts` | The `./testing` entry: helpers that only tests read. It is not part of the published build. |
| `src/generated/` | Generated files: the config defaults of the `pie` section and the tables for the editor. Never edit them by hand. Change the source and run `pnpm regen`. |
| `src/v12-specs/` | The unit tests that Mermaid 12 had for this diagram type, ported so that they run against this package. `scripts/port-v12-specs.ts` produces them. |
| `*.spec.ts` | Unit tests, beside the file they test. |

Larger packages have more entries. A diagram type with text output has `src/ascii.ts` and `src/ascii/`, published as the `./ascii` entry. Flowchart also has `./lanes`, a part of its drawing that loads only with the swimlane layout.

### The `plugin-*` family

A plugin adds something to the pipeline for every diagram type. A user installs and registers it; `mermaid` does not depend on any of them. All six are published.

| Package | What it does |
| --- | --- |
| [`plugin-autoload`](../../plugin-autoload) | In Node, registers every Mermaid plugin that the application's `package.json` lists. |
| [`plugin-hand-drawn`](../../plugin-hand-drawn) | Draws node, group and edge outlines in a sketched style. |
| [`plugin-html-labels`](../../plugin-html-labels) | Draws labels as sanitized HTML in a diagram mounted in a page. |
| [`plugin-icons`](../../plugin-icons) | Draws icons from Iconify icon packs, and loads a pack only for a diagram that uses it. |
| [`plugin-interactions`](../../plugin-interactions) | Adds click callbacks and the actor menus of sequence diagrams to a diagram mounted in a page. |
| [`plugin-math`](../../plugin-math) | Typesets TeX math written as `$$…$$` in labels. |

The [Plugin maker's guide](./plugin-makers-guide.md) explains how to write one.

### Layout engines

A layout engine places the nodes and routes the edges of a graph diagram. The default engine and a few others are part of core (`packages/core/src/layout/`). Four engines are packages of their own:

| Package | What it does | Published |
| --- | --- | --- |
| [`layout-elk`](../../layout-elk) | The ELK layouts (`layout: elk` and the `elk.*` names), built on elkjs. | Yes |
| [`layout-grid`](../../layout-grid) | The grid layout (`layout: grid`): nodes in rows and columns, with edges routed at right angles. | Yes |
| [`layout-tidy-tree`](../../layout-tidy-tree) | The tidy tree layout (`layout: tidy-tree`). | Yes |
| [`layout-tala`](../../layout-tala) | The TALA layout (`layout: tala`). | No, the package is private |

The [Layout maker's guide](./layout-makers-guide.md) explains how to write one.

### Language tooling

These packages give editors diagnostics, completion, hover, rename, folding and highlighting for Mermaid text. All four are published.

| Package | What it does |
| --- | --- |
| [`language-service`](../../language-service) | The editor-independent service. It uses the `./language` entry of each diagram package and no rendering code. |
| [`language-server`](../../language-server) | A language server that speaks the Language Server Protocol over stdio, for `.mmd` and `.mermaid` files. Its bin is `mermaid-language-server`. `examples/vscode` is a sample VS Code client. |
| [`language-service-codemirror`](../../language-service-codemirror) | The adapter for CodeMirror 6. |
| [`language-service-monaco`](../../language-service-monaco) | The adapter for the Monaco editor. |

`packages/language-service/examples/` holds a small CodeMirror page and a small Monaco page that the browser tests in `e2e/language/` open.

### Private packages

These packages are never published. They exist for testing, measuring and development.

| Package | What it does |
| --- | --- |
| [`conformance`](../../conformance) | Compares the output of the current code with Mermaid 12, which it installs from npm as a reference. It holds the corpus runners, one folder of tests per diagram type in `src/<type>/`, and in `divergences/` the list of intended differences with the reason for each. |
| [`bench`](../../bench) | The benchmark and the gates for bundle size and render speed. |
| [`dev`](../../dev) | The dev server behind `pnpm dev`, with its diagram explorer, and the page server that the browser tests use. |
| [`docs`](../) | The user documentation: syntax pages, config pages and the community guides, including this page. It is the folder `packages/docs`. It is not a member of the pnpm workspace. |

## Tools

Each folder in [`tools/`](../../../tools) is one tool.

| Folder | What it does |
| --- | --- |
| `check-deps/` | Checks what a published package may depend on. Run it with `pnpm check:deps`. |
| `ci/` | Decides which jobs and which tests a CI run needs for a given change, and splits the unit tests into shards. |
| `eslint-plugin/` | The repository's own ESLint rules, for example the rule that restricts which package may import which. |
| `gen-config/` | Generates the config types, defaults and key tables from the config schema, the table of first-party diagram types from the package manifests, and the theme variable tables. Run it with `pnpm gen:config`, `pnpm gen:registry` and `pnpm gen:theme`. |
| `gen-grammar/` | Reads each `grammar/*.ebnf` file and generates the editor highlighting grammars, the token category tables and the syntax reference. Its tests check that each hand-written parser agrees with its grammar. Run it with `pnpm gen:grammar`. |
| `gen-metrics/` | Generates the font width tables in `packages/core/src/text/metrics.ts` from font files. |
| `pre-push/` | The checks that the git `pre-push` hook runs on the files a push changes. |
| `release/` | The release scripts: the pre-release checks, the licence check (`pnpm check:licenses`) and the publish step. |
| `tala-oracle/` | A Go program, run by hand, that produces the reference results that the tests of `layout-tala` compare with. CI does not run it. |
| `vitest/` | A Vitest plugin for the conformance tests. |
| `workspace/` | Helpers that work on the whole workspace: the first step of `pnpm regen`, the check that generated files are up to date, and the runners behind `pnpm lint` and `pnpm check:static`. |

`pnpm regen` runs every generator. Run it after you change a schema, a grammar file, a package manifest or a `workspace.yaml`, and commit what it writes.

## End-to-end tests

[`e2e/`](../../../e2e) holds everything that needs a browser, and the diagram fixtures.

| Folder | What it holds |
| --- | --- |
| `diagrams/` | The fixtures: one `.mmd` file per diagram. See below. |
| `rendering/` | `mmd-snapshots.spec.ts`, which takes a screenshot of every fixture. The folders per diagram type beside it hold the Mermaid 12 specs. They are parked: the Playwright configuration does not run them. |
| `browser/` | Specs for behaviour that depends on a real browser, such as the canvas text measurer and themes. |
| `dom/` | Specs for the DOM adapter and for the plugins that work on a mounted diagram. They have their own Playwright configuration and run with `pnpm e2e:dom`. |
| `dev/` | Specs for the dev server and its diagram explorer. |
| `language/` | Specs for the CodeMirror and Monaco adapters. |
| `platform/` | Specs that build `mermaid` with different bundlers and load it from the CDN bundle. |
| `smoke/` | A short render test that runs in several browsers. |
| `other/` | Mermaid 12 specs that are not about one diagram type, such as configuration and security. They are parked as well. |
| `helpers/` | Code that the specs share. |

### Fixtures

A fixture is a file `e2e/diagrams/<type>/<tier>/<name>.mmd`, optionally in subfolders below the tier. It contains one diagram text, with front matter if the case needs config.

- `<type>` is the folder of a diagram type or a feature, for example `flowchart`, `class-diagram`, `pie` or `conf-and-directives`. The folder names are historical and are not always the id of the diagram package.
- `<tier>` is one of `pr-check`, `baseline`, `nightly-check` and `visual-check`. The tier decides how often the fixture is photographed. Fixtures in `pr-check` and `baseline` are compared on pull requests. Fixtures in `nightly-check` and `visual-check` are compared once a night.

Nothing lists the fixtures. A test finds them by walking the folders, so adding a file is enough. The same files are used in several places: the screenshot test, unit and conformance tests that render every fixture, and the diagram explorer of the dev server.

Most type folders also contain a `hand-drawn.txt`. Its first line tells the tests of `plugin-hand-drawn` whether this diagram type has a sketched style.

[Testing](./testing.md) explains when to add a fixture and which tier to choose.
