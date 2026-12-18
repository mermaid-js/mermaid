# Mermaid v13 — Design

Status: **Draft for review** · 2026-10-31, updated 2026-11-02 for the requirements review (D46–D63)
Implements: [REQUIREMENTS.md](REQUIREMENTS.md) · Decisions: [DECISIONS.md](DECISIONS.md) · Research: [research/](research/)

This document describes how v13 is built. It is written for the people who will implement M1, and it also sets the shape that M2–M5 must fit. Requirements are cited as `R-…`. Decisions that need an ADR are marked **[ADR-n]** and listed in §16. Places where this design adds something the decision log does not cover, or reads a decision a particular way, are marked **⚠ review**.

---

## 1. Overview

```
             ┌──────────────────────────── packages/core ─────────────────────────────┐
 text ──► preprocess ──► detect ──► parse ──► layout ──► render ──► serialise ──► svg string
          (front matter,  (plugin    (diagram  (shared    (diagram   (SvgWriter,
           directives,    detectors)  parser,   layered    draws via  escaping,
           comments,                  parser    engine or  SvgWriter  numbers)
           source map)                kit)      plugin)    + theme)
              │                         │          │           │
              ▼                         ▼          ▼           ▼
         ResolvedConfig (frozen) ── passed explicitly into every stage (R-ARCH-5)
                                        │
                                        └──► ParseResult also carries spans, symbols,
                                             diagnostics ──► language-service (M2.5)
                                   LayoutModel ──► diagram ascii hook + core/ascii (M2, §6.3)
```

The core rules:

- Every stage is a pure function of its inputs: plain data in, plain data out (R-ARCH-1, -2, -4).
- Core never reads the clock. A type that needs "now" (gantt) gets it from `RenderOptions.now`, which the `mermaid` API defaults to `Date.now()` at each call (R-API-8, D270, D275). The host time zone is an input, like the measured fonts: gantt's date arithmetic uses `Date`'s local-time methods, as v12 and the reference implementation do, so tests pin `TZ`.
- Nothing is global. Plugin registration is held by a `Registry` instance that the public `mermaid` package owns (§12).

## 2. Packages (R-PLUG-1, D25, D910)

```
packages/
  core/                 @mermaid-js/core      — pipeline, parser kit, measurer, layout (layered, tree, compass, swimlane), SvgWriter, theme, config
  shared/               @mermaid-js/shared    — subpath helpers shared by several diagram types (never a root barrel)
  diagram-<type>/       @mermaid-js/diagram-<type> — one package per diagram type (34 total): parser, model, layout, renderer, ./language facet
  mermaid-base/         @mermaid-js/mermaid-base — public API (default instance, named methods, zero-arg createMermaid), Registry,
                                                first-party detectors, DOM adapter, CDN plugin queue; no diagram packages (D910, D925)
  mermaid/              mermaid               — generated table of all 34 first-party diagram loaders, default instance, mermaid/slim,
                                                mermaid CLI, standard CDN build (D910, D912)
  mermaid-max/          @mermaid-js/mermaid-max — independent default instance pre-registering all eight public browser-compatible first-party
                                                plugins and layouts as lazy loaders, max defaults (HTML labels off, html in secure), max CDN build (D910, D911)
  layout-elk/           @mermaid-js/layout-elk — optional ELK layout engine (D171)
  layout-tidy-tree/     @mermaid-js/layout-tidy-tree — optional non-layered tidy-tree layout engine (D888)
  layout-grid/          @mermaid-js/layout-grid — optional grid layout engine, moved out of core (D914)
  plugin-hand-drawn/    @mermaid-js/plugin-hand-drawn — optional roughjs sketch extension (D300, D911)
  plugin-html-labels/   @mermaid-js/plugin-html-labels — optional DOMPurify HTML labels extension (D694, D911)
  plugin-icons/         @mermaid-js/plugin-icons — optional Iconify icon extension (D291, D911)
  plugin-interactions/  @mermaid-js/plugin-interactions — v12 click callbacks, actor menus, hover/fold interactions (§12.3, D911)
  plugin-math/          @mermaid-js/plugin-math — optional MathJax TeX math extension (D178)
  plugin-autoload/      @mermaid-js/plugin-autoload — Node-only package.json plugin scanner (D589; not in any tier)
  language-*/           @mermaid-js/language-{service,server,service-codemirror,service-monaco} — editor tooling (M2.5, §4.5; not in any tier)
  conformance/          (private) parity oracle, corpus runners, normalisers — devDeps: mermaid@12
  bench/                (private) size and speed gates (R-TEST-7)
tools/
  gen-metrics/          font metric table generator (§5.2)
  gen-config/           schema → per-package defaults + config reference doc (§9)
  gen-grammar/          grammar file → dev-only oracle parser, fuzz sentences, highlighters, syntax docs (§4.4)
```

**Distribution tiers (D910, D911).** Inside the `@mermaid-js` scope, a name starting with `mermaid-` is an installable entry point; building blocks start with `diagram-`, `layout-`, or `plugin-`. Each tier builds on the one below it:

| Package | Holds | Depends on |
| --- | --- | --- |
| `@mermaid-js/mermaid-base` | Public API (default instance, named methods, zero-arg `createMermaid`), registry, first-party detectors, DOM adapter; no bundled diagram types (D910, D925) | `@mermaid-js/core` (may also import `@mermaid-js/shared` subpaths) |
| `mermaid` | Generated table of all 34 first-party diagram loaders, default instance, `mermaid/slim`, `mermaid` CLI, standard CDN build | `@mermaid-js/mermaid-base`, `@mermaid-js/core`, the 34 `@mermaid-js/diagram-*` packages |
| `@mermaid-js/mermaid-max` | Lazy registration of all eight public browser-compatible first-party plugins and layouts, max defaults (HTML labels off, `html` in `secure`), own default instance, max CDN build | `mermaid`, `@mermaid-js/mermaid-base`, `@mermaid-js/plugin-hand-drawn`, `@mermaid-js/plugin-html-labels`, `@mermaid-js/plugin-icons`, `@mermaid-js/plugin-interactions`, `@mermaid-js/plugin-math`, `@mermaid-js/layout-elk`, `@mermaid-js/layout-tidy-tree`, `@mermaid-js/layout-grid` |

`core` exports these subpaths so diagram packages can import only what they need:

- `@mermaid-js/core/parser-kit`
- `/layout` (`layered`, `tree`, `compass`, `swimlane`; `grid` moved out to `@mermaid-js/layout-grid`, D914)
- `/svg`
- `/svg/framed` and `/svg/folded`: the open and folded block shapes of embedded diagrams (ADR-15), imported by host diagrams only, so they stay outside the core bundle
- `/text`
- `/theme`
- `/config`
- `/ascii` (M2): the text-grid kit (§6.3), never imported by an SVG render
- `/parser-kit/support` and `/text/tags-only`: helpers that every diagram package used to copy (AST id escaping and v12's entity placeholders; the inline spans of a label that draws no inline boxes, D566). Only diagram chunks import them, so they stay outside the core bundle (D557). The language-facet helpers (ranges, Markdown code, the token before an offset) are diagram code and live only in `@mermaid-js/shared/parser/facet` (D559, D593). The `<svg>` root and the config readers are diagram code too, `@mermaid-js/shared`'s `/svg/document` and `/config/readers` (D559, D594)
- `/text/markdown-warning`: `readLabel`, `labelSource` with the `MARKDOWN_NOT_READ` warning (D800, §5.3). Core's index does not re-export it, so it stays outside the core bundle (D557); the diagrams import it
- `/text/font-tables`: the check and the table measurer of integrator font tables (D645). No diagram package imports it; `mermaid` loads it as a chunk of its own, only when `fontTables` is set, so it stays outside the core bundle (R-PERF-1)

Tier entry exports (M3.5, §12.4, D910–D915):

- `@mermaid-js/mermaid-base`: `.` exports the same unified public API as `mermaid` and `@mermaid-js/mermaid-max` (default instance, named methods, zero-arg `createMermaid()`, and public API types; D910, D925), with no bundled diagrams — first-party diagrams register via `registerPlugins()` as eager objects or lazy `{ id, loader, ascii? }` entries; `./internal` is the workspace-internal factory and extension registration seam used by `mermaid` and `@mermaid-js/mermaid-max`. No CDN build.
- `mermaid`:
  - `.`: the public API and default instance (`dist/index.js`), identical in Node and browsers. It reads no `node_modules` (D585, D589), defaults `startOnLoad` to `false` on npm (D913), and ships no source maps (D915).
  - `./slim`: same unified public API as `@mermaid-js/mermaid-base` with no bundled diagram loaders (D910, D925).
  - `./dist/mermaid.esm.min.mjs` and `./dist/mermaid.esm.mjs`: the recommended code-split lazy ESM CDN build (D912).
  - `./dist/mermaid.min.js` and `./dist/mermaid.js`: self-contained single-file classic IIFE CDN builds with all 34 first-party diagrams and third-party licence notices inline, no lazy chunks (D912, amending D162); `unpkg`/`jsdelivr` point to `./dist/mermaid.min.js`.
  - `./dist/mermaid.core.mjs`: thin ESM re-export of `./index.js` kept for bundler consumers (D912).
- `@mermaid-js/mermaid-max`:
  - `.`: the same public API surface as `mermaid` with its own independent default instance, `startOnLoad: false` on npm (D913), and all eight browser plugins/layouts registered as lazy loaders (D910, D911).
  - Max CDN build: self-contained lazy ESM folder (`dist/mermaid-max.esm.min.mjs`, `dist/mermaid-max.esm.mjs`, and `dist/chunks/` containing core, all 34 diagrams, and lazy chunks for all eight plugins/layouts, with licence notices and no source maps; D910, D912, D915).

**Allowed dependency directions** (enforced by eslint `mermaid/import-boundaries`):

- `core` imports nothing outside itself.
- `shared` → `core`.
- `diagram-*` → `core` + `shared` subpaths. Never another `diagram-*`.
- `mermaid-base` → `core` + `shared` subpaths.
- `mermaid` → `mermaid-base` + `core` + `diagram-*` (never `shared`, so shared helpers load only with the diagrams that use them).
- `mermaid-max` → `mermaid` + `mermaid-base` + `plugin-*` + `layout-*` (never `core` or `shared`).
- `core`, `shared`, `diagram-*`, `mermaid-base` and `mermaid-max` import no `node:` module (R-ARCH-1). In `mermaid`, only the CLI bin (`src/cli.ts`, `src/cli-plugins.ts`) may.

## 3. Public API and runtime flow (R-API-*, R-COMPAT-5)

```ts
// packages/mermaid
render(id: string, text: string, container?: Element): Promise<RenderResult>   // v12 signature kept; = prepare + renderSync
render(id: string, text: string, options: RenderOptions & { format: 'ascii' }): Promise<TextRenderResult>   // M2 (D80)
prepare(text: string, options?: RenderOptions): Promise<Prepared>              // new (R-API-2): detect, parse, load resources
renderSync(text: string, options?: RenderOptions): RenderResult                 // new (R-API-2): sync, pure, loaded resources only
renderSync(text: string, options: RenderOptions & { format: 'ascii' }): TextRenderResult   // M2 (D80)
preload(req: { types?: string[]; iconPacks?: string[]; layouts?: string[]; math?: boolean }): Promise<void>  // new (R-API-2)
supportsFormat(type: string, format: 'svg' | 'ascii'): boolean                  // new (R-ASCII-5)
parse(text: string, parseOptions?: { suppressErrors?: boolean }): Promise<ParseResult | false>
initialize(config: MermaidConfig): void        // sets defaults for run()/render() calls (no global render state)
run(options?: RunOptions): Promise<void>
mount(el: Element, text: string, options?: MountOptions): Mounted               // new (R-API-7)
detectType(text: string): string
registerPlugins(plugins: (MermaidPlugin | LayoutLoader[])[], opts?: { lazyLoad?: boolean; replace?: boolean }): Promise<void>   // D920: diagrams, extensions, layouts
registerExternalDiagrams(defs: ExternalDiagram[], opts?: { lazyLoad?: boolean; replace?: boolean }): Promise<void>   // v12's: diagrams only (D920)
registerLayoutLoaders(loaders: LayoutLoader[]): void
registerIconPacks(packs: IconLoader[]): void   // v12's { name, icons } | { name, loader }, per API object (M4, D294); ICON_PACKS_UNSUPPORTED while no extension claims icons
setParseErrorHandler(fn): void                 // deprecated
init(config?, nodes?, callback?): Promise<void>  // deprecated: initialize + run (D643)
getRegisteredDiagramsMetadata(): { id }[]      // deprecated: v12's detector ids in order (D643)
startOnLoad: boolean                           // deprecated property; false stops contentLoaded's run (D643)

interface RenderResult {
  svg: string; diagramType: string;
  width: number; height: number;
  warnings: Warning[];
  bindFunctions?: (el: Element) => void;       // set only when the interactions plugin is installed (§12.3)
}
interface TextRenderResult {                   // M2 (R-ASCII-4, D80)
  format: 'ascii'; text: string;               // '\n' line ends, no trailing spaces, byte-deterministic
  columns: number; rows: number;
  diagramType: string; warnings: Warning[];
}
```

**The `initialize()` paradox.** v12's `initialize` writes global state. In v13, `mermaid` keeps one `defaults` object, which is set by `initialize`, and every call reads it once into its `ResolvedConfig`. This is the only module-level state, and it lives in the public package, not in core. Core functions all take config as an argument (R-ARCH-4, -5).

**Two phases (R-API-2, D51).** Everything that can wait on the network happens in `prepare`; everything after it is synchronous and pure.

`prepare(text)` (async):

1. `limits.checkSource(text)` (R-SEC-5).
2. `preprocess(text)` returns `{ bodyStart, frontMatter, directives }` (§4.1).
3. `registry.detect(body)` returns the plugin manifest; its entry is imported if not loaded.
4. `resolveConfig(…)` and `plugin.parse(body, ctx)` run once to find the **resource set**: the diagram package, the layout engine named by config, icon packs referenced by the AST, and math if any label uses it. Each plugin reports its needs through an optional `resources(ast, ctx)` method.
5. Missing resources are loaded in parallel. The parse result is cached against the text, so `renderSync` right after `prepare` doesn't parse twice.

`renderSync(text)` (sync):

1. Steps 1–3 above, without loading. A missing resource throws `NotLoadedError { missing: Resource[] }`, unless `options.placeholders` is set, in which case a placeholder is drawn (e.g. an empty icon box) and a warning added.
2. `resolveConfig(defaults, initializeConfig, frontMatter.config, directives, pluginDefaults)` returns a frozen `ResolvedConfig` (§9).
3. `plugin.parse(body, ctx)` returns `ParseResult<Model>` (§4). If it has error diagnostics, throw `MermaidError`. Extension `postParse` hooks run on the AST (§12.2).
4. `plugin.layout?(model, ctx)` returns the plugin's layout `L`. For graph diagrams that is a `LayoutModel`, usually from the shared engine through `ctx.layout(graph)` (§6). `postLayout` hooks run on `{ kind, diagram, layout }` (§12.2).
5. `plugin.render(layout, model, ctx, writer)` writes into an `SvgWriter` (§7). `postRender` hooks run on the node tree.
6. `writer.finish(root)` produces the string; `limits.checkOutput`.
7. The result is `{ svg, warnings: ctx.warnings, … }`.

`preload(…)` runs step 5 of `prepare` for an explicit list, for hosts such as markdown-it or SSR that can't await per diagram.

`ctx` is a `RenderContext`: `{ config, measurer, theme, limits, warn(), now }`. It's created per call, is frozen except for the warning sink, and is the only thing passed to plugins.

## 4. Parsing (R-PARSE-*, D14)

### 4.1 Preprocess (core)

Preprocessing keeps v12's semantics (P1) but **never rewrites the source text**. It scans and returns ranges into the original string, so every offset, line and column the parser sees is the user's own:

- CRLF: the lexer treats `\r\n` and `\r` as one newline; the text is not normalised
- **Front matter: one shared parser** in core (`core/frontmatter`), built on the parser kit like the diagram parsers instead of v12's fence regex. A line scanner finds the opening `---` (first non-blank line) and the closing `---` line. A `---` after the opening one with at most blank lines between them closes it only when no other `---` follows; otherwise it is the YAML's document marker and the later one closes (D894, D940). An unclosed fence is an error diagnostic whose `related` points at the opener. The YAML reader (below) reports diagnostics with real ranges, so a front-matter typo is reported at its own line like any diagram error. Every diagram type gets this for free, and no diagram parser ever sees front matter. Where it differs from v12's regex on edge inputs (e.g. no newline after the closing fence), the parity corpus finds the case and we decide each one.
- `%%{init|initialize|wrap}%%` directives are located by range and read, then left in place; the lexer skips them as trivia
- `%%` comments are **not stripped**. The parser kit has one shared `Comment` trivia token kind; lexers emit it and parsers skip it, so line numbers stay exact. v12's stripping is what breaks line numbers today, so v13 does not repeat it. Editors can still read comments from the token stream.
- entity decoding happens per label at parse time, on that label's own range

It is done in **linear-time scans only** (R-PARSE-7). Front matter is parsed by a built-in YAML subset reader, ported from the reference implementation's `util/yaml.ts`. That reader has prototype-key protection and a depth cap of 64.

Because nothing is rewritten, there is **no SourceMap**: diagnostics, symbols, statements and AST ranges use original offsets directly. If a later step ever has to rewrite text, it must record `Edit { at, removed, inserted }` and map back lazily, as the reference implementation does (`errors.ts:27-48`), and that needs an ADR.

### 4.2 Parser kit (`core/parser-kit`)

The kit has no grammar abstraction. It is a set of building blocks for hand-written lexers and recursive-descent parsers:

| Piece | Shape | Notes |
| --- | --- | --- |
| `TokenStream` | parallel arrays `kind: Uint16Array`, `start: Uint32Array`, `end: Uint32Array`, plus the `source` string the offsets point into | No token objects, and no per-token strings: a token's text is `tokenText(tokens, i)`, sliced from `source` on demand (#108). Kinds are numeric `const` objects (not TS `enum`, per lint rules). |
| `CharClass` | `Uint8Array(128)` tables + Unicode id-letter table (base-36 RLE, generated from `flow.jison`) | Port of the reference implementation's `util/unicode.ts` approach. |
| `Scanner` | sticky-regex helpers + linear matchers | Regexes on user input must pass a "no nested quantifier" lint (R-PARSE-7). |
| `Diagnostics` | `{ severity, code, message, range, expected?, related? }[]` | `related` points at the opener of an unclosed construct (R-ERR-2). |
| `Recovery` | `syncTo(stream, kinds)`: skip to next statement boundary (newline / `;` / `end`) | Lets the parser emit N diagnostics for N errors (R-PARSE-4). |
| `Symbols` | `{ name, kind, range, role: 'def' \| 'ref' }[]` | Each node id occurrence. Used for definition, references and rename (R-PARSE-3/5). |
| `Statements` | `{ kind, range, children? }[]` | For folding and code↔diagram highlighting. |
| `Expected` | groups raw token kinds into ≤ 5 human names ("an arrow such as `-->`") | Grouping table per diagram (R-ERR-2). |

```ts
interface ParseResult<M> {
  model: M;                       // plain, serialisable (structuredClone-able)
  ast: AstNode;                   // typed, documented, public (R-PARSE-8)
  diagnostics: Diagnostic[];      // errors + warnings, ranges in ORIGINAL source
  symbols: SymbolOccurrence[];
  statements: StatementSpan[];
  tokens?: TokenStream;           // only when ctx.config.internal.keepTokens (editors)
}
```

Spans cost almost nothing (the research measured 2 bytes gzipped for identifier spans), so they are always produced. Only the token stream, which can be large, is opt-in.

**AST and source ↔ diagram mapping (R-PARSE-8, D53).** `AstNode = { id: AstId, type, range, children? , … }`, with one exported type per node kind per diagram (`FlowNodeStmt`, `FlowEdge`, `FlowSubgraph`, …). `AstId` is a short **semantic** id built from the user's own names, not from offsets, so it survives edits elsewhere in the text, including edits to the element's own label:

- node: `n:A`; its second mention in the text: `n:A@2`
- edge: `e:A>B`; a second parallel edge between the same nodes: `e:A>B#2`
- subgraph: `s:<id>`
- statements without a user name (`style`, `classDef`, `linkStyle`, …): kind plus ordinal among its siblings, e.g. `st:3`

An id changes only when the element itself is renamed, or when a parallel edge or a same-kind anonymous statement is inserted before it. Both are edits the editor made, so it knows. Ids are computed in the parser with no extra pass. Each diagram defines its scheme in its AST types, and flowchart's is the one above. The model keeps the `AstId` of every vertex, edge and subgraph, and the renderer writes it as `data-ast` on the element it draws (`data-ast` is in the attribute allow-list). An editor maps a cursor to elements with `querySelectorAll('[data-ast="…"]')` and an element back to source through `ast` lookup by id. For a UI edit, such as a label text box, the editor patches the text at the node's current `range`, re-parses, and gets the same id back, so selection and focus survive. `data-id` (R-SVG-2) stays the user's id, which edges and repeated node mentions don't have uniquely.

### 4.3 Flowchart parser (`diagram-flowchart/src/parser/`)

- `lexer.ts`: a state machine that mirrors `flow.jison`'s start conditions, the way the reference implementation's flowchart lexer does. The Chevrotain branch's `flow.tokens.ts` / lexer specs serve as the token-level reference.
- `parser.ts`: recursive descent producing a `FlowModel`. It is not a v12 `FlowDB`, but there is a 1:1 normaliser to the `flow.db-parity.spec.ts` snapshot shape (§13.1).
- `FlowModel` = `{ direction, vertices: Map<id, Vertex>, edges: Edge[], classes, subgraphs, tooltips, links, accTitle, accDescr, warnings }`. It keeps insertion order (R-ARCH-7).
- Shape data `@{ … }` is parsed with the core YAML reader. Shape names are validated against v12's list, with v12's error messages.
- `click … callback|call` is parsed into the model (`FlowModel.callbacks`). The renderer ignores it. If no extension plugin claims callbacks (§12.3), a warning diagnostic `CALLBACK_IGNORED` is added (R-SVG-5).

### 4.4 Grammar files (R-PARSE-9, D54)

Each diagram package has `grammar/<type>.ebnf`: a concise EBNF with lexer modes (the equivalent of jison start conditions). It is the normative definition of the syntax; the hand-written parser is the fast implementation of it. `tools/gen-grammar` turns it into:

| Output | Used for | Ships? |
| --- | --- | --- |
| A generated reference parser (table-driven, slow is fine) | Differential test against the hand-written parser in CI: same accept/reject and same AST shape on the corpus and on generated sentences | No (dev/CI only) |
| A sentence generator (bounded depth, weighted by corpus frequency) | Fuzz input for R-SEC-7 and the differential test | No |
| TextMate, Monarch and Lezer grammars | Syntax highlighting in VS Code, Monaco, CodeMirror (R-LANG-2) | As separate artefacts, not in core |
| Syntax reference page | Docs | Docs only |

Conflicts between the three sources of truth are resolved in this order: the oracle (`mermaid@12`) decides what is valid syntax (R-COMPAT-2); the grammar file is fixed to match; the hand-written parser must match the grammar. A divergence from the oracle is listed in `divergences.json` as usual.

### 4.5 Language service (M2.5, R-LANG-*, D88–D99)

Built only on parser kit outputs (R-LANG-1). Four packages (D88):

| Package | Deps | Contents |
| --- | --- | --- |
| `@mermaid-js/language-service` | none at runtime | document model, generic features, `firstPartyFacets` |
| `@mermaid-js/language-service-codemirror` | peer `@codemirror/*` | `mermaid()` extension |
| `@mermaid-js/language-service-monaco` | peer `monaco-editor` | `registerMermaid(monaco)` |
| `@mermaid-js/language-server` | `vscode-languageserver`, `mermaid` (its plugin scan, D577) | LSP over stdio, `mermaid-language-server` bin |

**Language facet (R-LANG-8, D89).** Diagram knowledge stays in the diagram package, exported from `./language` with no renderer imports. The types live in `@mermaid-js/core/parser-kit` (diagram packages import only core) and `@mermaid-js/language-service` re-exports every one a facet author needs:

```ts
interface LanguageFacet<A extends AstNode = AstNode> {
  id: string;                                            // 'flowchart'
  parse(text: string, opts: { keepTokens: true; probe?: number }): ParseResult<unknown, A>;
  categories: Readonly<Record<TokenKind, TokenCategory>>; // generated by gen-grammar (D94)
  namespaces: readonly (readonly string[])[];            // flowchart: [['node','subgraph'], ['class'], ['edge']]
  standalone?: readonly string[];                        // kinds whose occurrences are each a symbol of their own (mindmap: ['node'], D289)
  isValidId(name: string, kind?: string): string | undefined; // per symbol kind; undefined = ok, else the reason (D92)
  nameSyntax?: NameSyntax;                               // names the service cannot read or write itself (sankey CSV fields, D398)
  completions(probe: ProbeResult, doc: DocumentView<A>): CompletionItem[]; // D95
  hover(at: HoverTarget, doc: DocumentView<A>): Hover | undefined;        // D93; docs from the syntax reference
}
interface NameSyntax {
  read(text: string, s: SymbolOccurrence): { range: Range; quote?: string } | undefined; // what a rename replaces; undefined drops it
  write(newName: string, at: { range: Range; quote?: string }, text: string): { range: Range; newText: string }; // the edit
}
interface DocumentView<A> { text: string; result: ParseResult<unknown, A> } // read-only; hover: the snapshot's parse, completions: the probe parse
interface HoverTarget {
  offset: number;
  token?: { kind: TokenKind; range: Range };   // the non-blank token under (or ending at) the offset
  symbol?: SymbolOccurrence;                   // the parser's symbol occurrence there
}
```

`parse` contract: the whole text (front matter and directives included), N errors in, N diagnostics out, never throws, pure. It need not repeat preprocess diagnostics: the service merges `preprocess(text).diagnostics` itself and drops one the facet also reports (same code and range). A facet whose `parse` throws gets one `LANGUAGE_FACET_FAILED` error on the header word and generic features only for that text.

The manifest gets `"language": "./dist/language.js"`. `firstPartyFacets` is generated like `registry.gen.ts` (§12.4), one row per v12 type in detector order: `{ type, id, section?, detector, load? }` (`type` the v12 type such as `flowchart-v2`, `id` the diagram id, `section` the config section the renderer reads, `load` only for a type with a v13 facet). Third-party rows (`FacetEntry`, which may carry the `facet` itself instead of `load`) are passed to `createLanguageService({ facets })`. The LSP server finds them only when the client opts in with `initializationOptions.mermaid.plugins: true` (D157); by default it serves first-party types only and runs no code from the opened folder. Then it scans each workspace folder's own `node_modules` with `@mermaid-js/plugin-autoload`'s scan (D577, D589), so the editor and the renderer accept and skip the same packages, and keeps the diagram packages whose manifest has `language` (5 s per import). A client that names no workspace folder gets no scan, not even of the working directory (D578). Each document opened later also has its nearest package root scanned, once per session, when one workspace folder holds both the document and that root; new facets rebuild the service and re-publish the open documents' diagnostics, so a plugin in a nested workspace package is found (D579).

**Document model (R-LANG-4, D90, D155).**

```ts
const service = createLanguageService({ facets?, schema? });
await service.preload({ types? });       // loads facets first (default: every row with a load), like render's preload (ADR-9); never rejects
const doc = service.update(uri, text);   // synchronous, complete, immutable snapshot; full re-parse
doc.diagnostics(); doc.definition(offset); doc.references(offset, includeDeclaration?);
doc.prepareRename(offset); doc.rename(offset, newName);   // edits or { refused: reason }
doc.hover(offset); doc.completions(offset);
doc.symbols();                                            // the outline: each symbol once, nested (D580)
doc.foldingRanges(); doc.lineFoldingRanges();             // offsets; by line as editors fold
doc.semanticTokens(); doc.lineSemanticTokens();           // whole tokens; cut per line
doc.lines();                                              // the text's LineIndex
doc.astAt(offset); doc.rangeOf(astId);                    // R-LANG-6, D97
```

`DocumentSnapshot` is an interface: hosts cannot construct one, and the snapshot's parse is not reachable from it. Everything a query returns is frozen; a facet's hover gets a `DocumentView` whose parse is frozen (the result, its diagnostics, the symbol and statement arrays, the token, AST and model objects), and the queries copy what they need out of it before the facet runs (D90).

`update` never returns a partial snapshot. A detected type whose facet was not preloaded gets one `LANGUAGE_NOT_LOADED` info diagnostic naming the type, plus the generic features, until the host preloads it. A facet whose load failed gets a `LANGUAGE_LOAD_FAILED` warning (also when the module has no complete facet: `completions` and `hover` are required), one whose `parse` throws a `LANGUAGE_FACET_FAILED` error; both serve generic features only. A facet query that throws (`hover`, `completions`, `isValidId` and the other rename hooks) is caught where the service calls it: hover gives `undefined`, completions `[]`, rename a refusal naming the failure (R-LANG-4, #809).

All positions are UTF-16 offsets into the full text, as the parser already uses; adapters convert with `LineIndex`. The snapshot keeps the `ParseResult` (with tokens). Queries are computed lazily and memoised on the snapshot. `completions(offset)` re-parses with `probe: offset`. Budget: update + all queries ≤ 15 ms (D156) at 50k chars.

**Feature sources.**

| Feature | From |
| --- | --- |
| diagnostics | `preprocess` + `parse` diagnostics as they are, each once (D91); front-matter config warnings (D96); info diagnostic for a type with no facet |
| definition / references / rename | `symbols` grouped by the facet's `namespaces`; definition = first `def` (D92); an occurrence of a `standalone` kind is its own symbol (D289); a facet's `nameSyntax` reads where each name is written and writes each rename's edit (escapes, quotes added), and `isValidId` then judges every new name, quoted or not (D398) |
| symbols (outline) | each symbol's definition (as `definition` finds it), once; its range is the innermost `statements` span holding the definition, and a symbol nests under the nearest symbol whose span holds that span (a subgraph, a composite state, a namespace) (D580) |
| folding | every `statements` span covering more than one line (subgraphs, multi-line `accDescr { }` and `@{ }`), plus the front-matter range; `lineFoldingRanges` keeps a closing `end`/`}`/`---` line visible, one fold per start line |
| semantic tokens | `tokens` × facet `categories`, modifiers from symbol roles (D94); `lineSemanticTokens` cuts them per line without continuation indentation, never overlapping |
| completion | probe (below) × facet `completions` (D95); config keys from the schema (D96) |
| hover | AST + model via the facet (D93); config keys from the schema |
| astAt / rangeOf | AST ids and ranges (R-PARSE-8) |

The service also exports what makes the three adapters show the same thing: `lineFoldingRanges`, `lineSemanticTokens` and `encodeSemanticTokens` (LSP/Monaco data), `diagnosticMessage` (the message with `Expected: …`, as core's `formatDiagnostic` renders it) and `COMPLETION_TRIGGERS`.

**Probe (R-LANG-7, D95).** The kit gets a `Probe` recorder for an optional offset. At the first token that ends at or after it, every kind the parser tests there is recorded: `TokenCursor.at`/`eat`/`peek` do it for parsers built on the cursor, and parsers with their own token loop (flowchart's parser indexes the stream directly) call `probe.tested(kinds)` at the same decision points where they build `fail([...])` expectation lists. The lexer records its state (flowchart: the `S` start condition) at the offset. The parse continues with normal recovery. `ParseResult.probe = { offset, expected: TokenKind[], mode: string, prefix: Range }`. Without a probe the cursor takes no extra branch on the hot path.

**Front matter (R-LANG-5, D96).** The YAML reader gains an opt-in mode that returns a node tree with key and value ranges and keeps reading after an error (one error per bad line). The service walks `config:` against the gen-config JSON schema, scoped to the detected type.

**Adapters (R-LANG-2, D98).** Each awaits `service.preload()` before its first snapshot (D155). CodeMirror: Lezer language from #21, `linter`, `autocompletion`, `hoverTooltip`, `foldService`, semantic-token decorations, a cursor → `AstId` facet; diagnostics debounced ~150 ms. Monaco: language id, Monarch tokens from #21, every provider. LSP: stdio, push diagnostics, `textDocument/{definition,references,documentHighlight,prepareRename,rename,hover,foldingRange,selectionRange,documentSymbol,semanticTokens/full,completion}` (highlights from `references`, the definition a write; selection ranges from the name, `astAt`/`rangeOf`, the multi-line statements and the whole text, each strictly inside the next; the outline from `symbols`, flat with container names for a client without hierarchical symbols), `.mmd`/`.mermaid` and language id `mermaid`; third-party facets only on opt-in (D157). On opt-in (`mermaid.markdown`, D581) it also serves Markdown documents (`.md`/`.markdown`/`.mdx`, language id `markdown`/`mdx`): the service's `mermaidFences` finds each Mermaid fence, each body is analysed under a uri of its own, and every offset is moved by the body's start, so nothing outside a fence is answered or edited; folding and semantic tokens of a Markdown document stay with the client's Markdown server unless `mermaid.markdownTokensAndFolding` is on too. All three take folds, per-line tokens, diagnostic messages (related places kept) and completion trigger characters from the service, so one document looks the same in each. First-paint highlighting (Lezer, Monarch) is generated for flowchart only today; other types get semantic tokens once their facet lands.

**M2.5 work breakdown** (spec #26; items 1–11 are #27–#36 and #38, in order):

| # | Work item | R-ids | Depends |
| --- | --- | --- | --- |
| 1 | Parser-kit probe mode + flowchart wiring | R-LANG-7 | M1 #6, #8 |
| 2 | gen-grammar kind → category table + four-way agreement test | R-LANG-1 | M1 #21 |
| 3 | Flowchart parser-only entry and `./language` facet skeleton, manifest `language` | R-LANG-8 | M1 #8 |
| 4 | YAML reader with key/value ranges and error recovery | R-LANG-5 | M1 #5 |
| 5 | language-service core: snapshot, diagnostics, symbols features, folding, semantic tokens, astAt/rangeOf, firstPartyFacets | R-LANG-1/4/6 | 2, 3 |
| 6 | Completion and hover (flowchart facet tables) | R-LANG-1 | 1, 5 |
| 7 | Front-matter config completion/hover/warnings | R-LANG-5 | 4, 5 |
| 8 | Golden suite, oracle expectations through the service, property/budget tests | R-LANG-3/4 | 5 |
| 9 | CodeMirror adapter + example editor | R-LANG-2 | 6 |
| 10 | Monaco adapter + example editor | R-LANG-2 | 6 |
| 11 | LSP server + scripted client test | R-LANG-2 | 6 |

## 5. Text (R-TEXT-*, D17)

### 5.1 Measurer

```ts
interface Measurer {
  width(text: string, font: FontKey, style: StyleBits): number;   // px at font.size
  metrics(font: FontKey): { ascent: number; descent: number; lineHeight: number };
  readonly id: string;   // part of determinism key (R-ARCH-6)
}
type FontKey = { family: string; size: number; weight: number };  // interned
type StyleBits = number;  // Bold|Italic|Mono|Sub|Sup|Underline
```

- **`canvasMeasurer`** is the browser default. It measures the whole string with `measureText` (OffscreenCanvas when available), keeps an LRU cache of 20k entries per font, and doesn't cache widths while `document.fonts.check` is false. The cache is cleared when `document.fonts.size` changes. Core doesn't import it; `mermaid` injects it, so core stays free of the DOM (R-ARCH-1).
- **`tableMeasurer`** is the Node default and is always used under `deterministic: true`, even when an integrator passes a `measurer` (R-TEXT-7). It sums packed advance widths and applies the wide, zero-width and default-width rules. It is used in all tests.
- **Font tables (D645).** `initialize({ fontTables })` is an integrator-only option, like `measurer`: diagram text never sets it (R-SEC-6). Each entry is `{ format: 1, family, aliases?, ascent, descent, lineGap, regular, bold? }`, with `regular` and `bold` packed as in `FACES` (382 base-36 digits each); without `bold`, bold text uses the regular advances. Format 2 (D895) adds `ranges`, a list of `{ from, to, regular, bold? }` blocks past Latin-1 and within the BMP, packed the same way; a character in a range is measured with its advance there (the first range that has it), and every other character as in format 1. A range gives advances only to characters the measurer has no rule for: zero-width, wide and surrogate code units, and monospace text, are measured by rule whatever a range says. Two base-36 digits hold at most 1295 thousandths of an em, in either format; `mermaid font-table` caps a wider glyph there and warns. `mermaid font-table` makes either format (§5.2). Core's `createTableMeasurer({ faces })` (`@mermaid-js/core/text/font-tables`, a chunk loaded only when `fontTables` is set) builds a table measurer that looks a family up in those entries (by family and aliases), then in the built-in tables and their aliases (§5.2), then falls back to Arial; `tableMeasurer` is the one with no extra faces. Each measurer has its own caches. `mermaid` uses it wherever it uses the table measurer: under `deterministic: true` everywhere, and in Node and workers by default. In a browser without `deterministic`, the canvas measurer still wins, because it measures the font actually drawn, and an integrator `measurer` still wins except under `deterministic`. `initialize()` only keeps the tables: the first `prepare()`, `render()` or `preload()` loads the chunk and checks them, and a malformed entry rejects it with `MermaidError { code: 'SEMANTIC' }` naming the entry. `renderSync` before that throws `NotLoadedError` (`kind: 'fontTables'`), as for a diagram that is not loaded. The measurer's `id` is `table` without extra faces and `table:<hash>` with them, a hash of the normalised entries; the id prefix (R-ARCH-6) keys on it, so equal tables give equal output and different tables different keys.
- **Vertical metrics** come from the table (ascent/descent), not a fixed 0.35 em shift. This is an improvement on the reference implementation: labels centre correctly for fonts with unusual metrics.

### 5.2 Fonts

The default font stack is `Arimo, Arial, "Liberation Sans", Helvetica, sans-serif`, for every built-in theme (D895). It differs from v12, whose themes named Trebuchet MS or Recursive. Spec mermaid-js/mermaid-v13#1688 implements this section.

- **One stack, one table.** Arimo, Arial, Liberation Sans and Helvetica have the same advance widths, so one table is right whichever of them draws the text. Arial is on macOS and Windows; Liberation Sans or Arimo stands in for it on Linux. Arimo is first so that a page which loads it gets the same glyphs everywhere.
- **Names and tables only.** `mermaid` ships no font file and emits no `@font-face` or `@import`. Font metrics are facts, so no font files are shipped.
- **Built-in tables.** Core has a sans table, generated from Arimo, with the aliases `arial`, `liberation sans` and `helvetica`, and a **Courier New** table. Each has regular and bold advances for printable ASCII plus Latin-1.
- Map the monospace names to the Courier New table (D644): `courier`, `monospace`, `ui-monospace`, and the monospace fonts whose advance is within 1% of Courier New's 600/1000 em (Andale Mono, DejaVu Sans Mono, Liberation Mono, Menlo, Monaco, PT Mono).
- Resolve the first family in the stack that has a table or maps to one.
- For an unknown family, fall back to the sans table.
- **Other fonts.** A table for any other font is passed through `fontTables` (§5.1, D645). `mermaid` ships ready-made tables for Trebuchet MS, Verdana and Recursive as `mermaid/fonts/<name>.json`. The CLI command `mermaid font-table` makes one from a TTF, OTF or WOFF2 file, including a variable font at chosen weights, and with `--ranges` adds extended Latin, Greek and Cyrillic in table format 2.
- Generate the built-in tables with `tools/gen-metrics`, which uses the same font reader as the CLI command. It also reads the Trebuchet MS and Verdana rows, which no open font gives, into `tools/gen-metrics/src/opt-in-metrics.ts`; `pnpm regen` (`pnpm gen:fonts`) writes them as `mermaid/fonts/trebuchet-ms.json` and `verdana.json`, and `mermaid`'s build copies them to `dist/fonts/` with a `FontTable` type.
- **What is promised.** With no fonts installed, the layout is correct for the stack. Rasterizing on a server needs a font installed there. A machine with none of the named fonts draws `sans-serif` and may not fit; nothing detects that at run time.

### 5.3 Labels

`layoutLabel(raw, font, maxWidth, measurer, options?) → LabelBox { lines: Run[][], width, height }`:

- **Modes (D562):** `options.markup` says what a label's source may hold besides text. A diagram does not choose it: it reads each label with the label handler, `labelSource` (or `readLabel`, below), and passes the handler's `text` and `markup` on (#1368).

  | `markup` | Handles | v12 equivalent |
  | --- | --- | --- |
  | `plain` (default) | character references, `<br>`, the `<b>`/`<i>` HTML subset, SVG-native `<a href="…">…</a>`, and (when `imageLabels: true`) `<img …>` | text drawn without `createText` Markdown |
  | `emphasis` | plain, plus `**`, `*`, `__`, `_` | a label passed through `createText`. The handler never gives it; it stays for extensions that read emphasis as core does (`emphasisAt`, D695) |
  | `markdown` | emphasis, plus inline code, bullet lists, backslash escapes, `[text](url)` links, and (when `imageLabels: true`) `![alt](url)` images | a Markdown string (`` "`…`" ``) |

  `emphasis` splits lines as `plain` does and never reads `- ` as a bullet or a backtick as code.

- **Written `\n` (D797):** the label handler (`labelSource`) turns a backslash and an `n` written as two characters into a break in every label, markdown string or not, except inside `$$…$$` math, and drops blank lines between written lines and breaks at the end. `layoutLabel` itself breaks only at `<br>` and line ends: a written `\n` that reaches it is text.
- **Fast path:** a plain label without `<`, `&`, `*`, `_` or `` ` `` is measured once and wrapped only if it overflows (from the reference implementation). In `markdown` mode, `[` also takes the general path so `[text](url)` and `![alt](url)` are scanned, while plain labels without `<` pay zero overhead.
- **Markdown strings:** bold, italic, inline code and line breaks (R-TEXT-2), plus bullet lists (R-TEXT-11): a line starting with `- ` or `* ` inside a markdown string becomes a list run, with one nesting level from leading indentation. It is drawn as a `•` (or `◦` when nested) followed by a hanging indent of the bullet width plus one space; wrapped continuation lines align to the text, not the bullet. Plain labels never treat `- ` as a bullet.
- **HTML subset, inline links and inline images (D566, D710, D801, D904, D907):** `<br>` breaks the line; `<b>`/`<strong>`, `<i>`/`<em>`, `<u>`/`<ins>`, `<s>`/`<strike>`/`<del>`, `<sub>` and `<sup>` become style bits. SVG-native inline links (`<a href="…">…</a>` in plain and markdown labels; `[text](url)` and `[text](url "title")` in markdown labels) are enabled whenever `inline.link` is set (fail-closed when `inline` is omitted or wrapped with `tagsOnly`): `<a>` accepts only `href`, `target` and `title`, checks `href` with `checkUrl` (`securityLevel` and `linkSchemes`, always refusing `javascript:`, `vbscript:`, `data:`, and `file:`), defaults `target` to `_blank` (with automatic `rel="noopener noreferrer"` in `SvgWriter`) and checks explicit targets with `checkLinkTarget`, and falls back to link text on `URL_REFUSED`. `SvgWriter.label()` emits `<a>` around consecutive `<tspan>` runs sharing the same link (with `<title>` when set) and wraps clickable inline boxes inside `<a>` in `writeBoxed()`, flattening any inner link to plain text with a warning when an outer `<a>` (from `click` or `link`) is already open. SVG-native inline images (`<img …>` in plain and markdown labels; pure CommonMark `![alt](url)` in markdown labels; clickable images `[![alt](img)](url)` and `<a href="…"><img …/></a>`) are gated behind the integrator-only `imageLabels: true` option (off by default, skipped in `tagsOnly` labels), validated with `checkImageUrl` (`http`, `https`, relative, and raster `data:image/png|jpeg|gif|webp`; `stricter` allows relative and raster `data:image/*` only), and sized deterministically (`w × h`, single dimension → square, default `5 × fontSize`, max 4000 px, `alt` → `aria-label`). Text output (`format: 'ascii'`) draws link text with `ASCII_DROPPED` (`feature: 'link'`) and image `alt` text (or source) with `ASCII_DROPPED` (`feature: 'image'`). Every other tag, with or without attributes, start or end, `<script>…</script>` included, is drawn as written text, and so is anything else shaped like a tag (R-TEXT-3, #1440). Nothing is dropped, so there is no `HTML_DROPPED` warning; the writer escapes the text (D471).
- **`MARKDOWN_NOT_READ` (D800, D907):** in the default mode, markdown outside a markdown string is drawn as written. A diagram reads each label with `readLabel(label, options, ctx)` of `@mermaid-js/core/text/markdown-warning`, which returns what `labelSource(label, options, ctx.config)` does (`warnMarkdownOutside` with the same arguments only warns). When the label is read `plain` (no markdown string, `markdownAlwaysOn` not set) and a line holds an emphasis pair (`**`, `__`, `*` or `_` around text), a Markdown link (`[text](url)` with a URL/path/anchor destination), or (when `imageLabels: true`) a Markdown image (`![alt](url)`), the render gives one warning, through `ctx.inline.warn`, that names both ways back: a markdown string, or `markdownAlwaysOn: true`. Ordinary text stays quiet: a mark after or before a letter, digit or `_` (`snake_case`, `my_file_name.ts`, `__init__.py`, `2*3*4`), a mark next to a blank or another mark (`a * b * c`, `[*]`, a lone `*`), bracket prose without a URL/path/anchor destination (`[x]`, `arr[0](x)`, `see [1](2)`, `[TODO](later)`), marks in math or a code span, and code spans and list markers themselves.
- **Wrapping:** greedy, word-based, CJK-aware with kinsoku rules, and handles soft hyphen and ZWSP (R-TEXT-8). A ZWSP is a break opportunity and stays in the drawn text (D646). A hyphen between a letter or digit and a letter is a break opportunity too (UAX #14 HY, #394), so `well-known` can break after `well-`; not before a digit, after a leading hyphen or inside a run of hyphens. A word wider than the line is split between characters, unless the caller passes `keepWords`, which keeps it whole on a line of its own (#515, #649).
- **Emitted** as one `<text>`, with `<tspan>` only for multi-run or multi-line labels.
- **Inline boxes (D177, M3.5):** an extension registers a provider for a delimiter pair (`ExtensionPlugin.inline`, §12.2). Before anything else, label layout hands each delimited span (the text between the delimiters, untouched by line breaks, markdown or HTML) to its provider with the label's font, `measurer.metrics(font)` and `ex` (half the font size: the tables carry no x-height). The provider returns a measured box `{ width, height, baseline, node }`, where `node` is an `SvgFragment` (a detached `{ tag, attrs, children }` tree), or `undefined` to keep the span as written (for example while its engine has not loaded). The box becomes a run `{ kind: 'box', text, width, height, baseline, node }` whose `text` is its source as written, so text output and other text readers see the TeX. Line breaking treats a box as one unbreakable piece: it moves to a new line when it does not fit and is never split. A box taller than the font grows its line (above and below the baseline), recorded as `LabelBox.baselines`. `SvgWriter.label()` draws a label that holds a box with `text-anchor: start` and every line placed from its measured widths; each box follows the `<text>` as a `<g transform="translate(…)">` at its top-left corner, its baseline on the line's, carrying the label's `class`, `fill` and `style`. The writer replays the fragment through `open`/`leaf`/`text`/`close`, so the allow-list holds (R-SEC-2). Boxes reach a label through `layoutLabel`'s `inline` option, set from `RenderContext.inline` (SVG only; text output shows every span as written). A label boxes at most 32 spans, each marked by a placeholder in U+FDD0–U+FDEF, so a label that already holds one of those boxes none; either case shows the spans as written with one `INLINE_LIMIT` warning per render.
- **Pattern providers (D293, M4):** a provider may give a `pattern: RegExp` instead of `open`/`close`. Every non-empty match is a span, and `box` gets the whole match (`fa:fa-car`), so label icons, which have no closing delimiter, use the same boxes. Its flags are kept except `g`, `y` and `m`. Of every provider's next span, the one that starts first wins, whether pair or pattern; on a tie, the first registered provider.
- **Whole-label providers (D695):** an extension may lay out a whole label (`ExtensionPlugin.label`, §12.2). Label layout asks the registered providers, in registration order, before it looks for inline spans, with the label's source as written, the inline request plus the label's wrap width (`maxWidth`), `markup` mode and, where the diagram widens the label's shape, that width (`minWidth`, D930), and the hook context. The first box returned is the label's only run, drawn like any inline box; `undefined` leaves the label to core. Text output never asks. This is how `@mermaid-js/plugin-html-labels` sizes a label as HTML: its box holds an allow-listed placeholder, and the HTML enters the mounted DOM in `afterMount` (D694).
- **A label's role (D699):** `options.role` says what the label names: `node`, `edge` or `group`. Core lays every role out the same way; a whole-label provider gets it as `LabelRequest.role` (the HTML labels plugin gives v12's `nodeLabel` and `edgeLabel` classes from it). It is optional, and `undefined` says nothing. Flowchart sets it; the other types follow.
- **Without a provider**, a label is laid out exactly as before (byte-identical output), and a label with a `$$…$$` pair adds one `MATH_NOT_RENDERED` warning per render. A label with an icon, D296's `(fa[bdklrs]?):fa-([\w-]+)` with no left boundary, adds one `ICON_NOT_RENDERED` per render, unless a pattern provider matches all of that text (the icons extension then warns about icons it cannot draw, D291). Core's warnings name only the feature, never a package (D153, D176); `@mermaid-js/mermaid-base`'s `toWarning()` appends the `@mermaid-js/mermaid-max` / migration-guide upgrade hint when no corresponding plugin is registered (D910, #1719). Text output shows both as written, with one `ASCII_DROPPED` per feature (`math`, `icon`; D179, D299).

## 6. Layout (R-LAYOUT-*, D18)

### 6.1 Interface

```ts
interface LayoutGraph {
  direction: 'TB' | 'BT' | 'LR' | 'RL';
  nodes: { id: string; width: number; height: number; parent?: string; shape?: string }[];
  edges: { id: string; source: string; target: string; minLen: number; label?: { width: number; height: number } }[];
  groups: { id: string; parent?: string; direction?: Dir; padding: Box; title?: { width: number; height: number }; algorithm?: string }[];
  spacing: { node: number; rank: number; edge: number };
  availableWidth?: number;          // R-LAYOUT-5
}
interface LayoutModel {
  width: number; height: number;
  nodes: Map<string, { x: number; y: number; width: number; height: number }>;
  edges: Map<string, { points: Point[]; label?: Point; ports: { source: Side; target: Side } }>;
  groups: Map<string, { x: number; y: number; width: number; height: number; title: Point }>;
  direction: Dir;                   // may differ from input when availableWidth flipped it
}
type LayoutEngine = (g: LayoutGraph, ctx: LayoutContext) => LayoutModel;   // synchronous (D172)
interface LayoutContext { config?: ResolvedConfig; warn?: (w: { code: string; message: string }) => void }   // M3.5: `mermaid` always passes the render's config; D879: and its warning sink
```

**Scope.** `LayoutGraph` and `LayoutModel` are the shared contract for **graph diagrams** (flowchart, class, state, ER, …) that call `ctx.layout(graph)`. They are not the universal layout output. A non-graph diagram (Sankey, pie, gantt, xychart, …) defines its own layout type `L` and computes it in `plugin.layout` (§12.1). It may reuse `core/layout` primitives, such as rank assignment for Sankey columns, without the whole engine. Measurement-before-layout applies to every `L`. DDLT-style fixtures and the shared ASCII path apply to `LayoutModel` only.

The rules:

- The graph and the result are plain data, so the ASCII backend (M2) and DDLT-style fixtures can use them directly (R-ARCH-3).
- Measurement happens **before** layout: diagram code fills in `width` and `height` using the injected measurer, and the engine never measures. Layout depends on the measurer and the unit profile only, never on a backend (R-ARCH-3, D57, D77). For ASCII the same code runs with the cell measurer and the cell profile (widths in cells, heights in rows), so the ASCII path receives a normal `LayoutModel` and never measures itself (§6.3).
- The engine is selected by the `layout` config key. `layered` is the default, unless the diagram plugin names its own in `layoutEngine` (§12.1, D284): mindmap's is `tree`. Other engines are registered via `registerLayoutLoaders` (R-LAYOUT-2) or a `layout` manifest (§12.1).
- **Pins (D784).** `LayoutNode.pin` is the centre an author pinned the node to, in absolute layout units. A diagram fills it only through `pinFor` of `@mermaid-js/shared/layout/pin`, the one function that knows whether the syntax's `x` and `y` are the corner (for now) or the centre. Only an engine whose loader or layout manifest lists `supports: ['pin']` reads it. The engine has no warning channel, so where the layout is chosen `mermaid` warns `LAYOUT_PIN_IGNORED` once per diagram when a laid-out graph has a pin and the engine that draws (a stand-in for an unknown name, or `layered` for text output, included) does not list it. `layered`, `tree`, `compass` and `elk` list nothing.
- **Grid placements (D879).** `LayoutNode.placement` and `LayoutGroup.placement` carry an author's `row`, `column`, `horizontalAlign` and `verticalAlign` for the `grid` engine as written, unchecked, plus `key`, the id `grid.placements` names the item by where that differs from its layout id. Flowchart and agentflow copy their `@{ … }` values with `copyPlacement` of `@mermaid-js/shared/layout`. Class, ER, requirement, use case and mindmap set `key` under `layout: grid` with `withPlacementKeys` of `@mermaid-js/shared/layout/placement-key`. Only the grid engine reads the field, through `resolvePlacements` of `@mermaid-js/core/layout/grid`, which also reads `grid.placements` and is the only code that knows the syntax: the `__` key drop, the safe-integer check (`GRID_INVALID_COORDINATE`, a typed error), the alignment names, inline over map, the `GRID_PLACEMENT_UNKNOWN_ID` and `GRID_PLACEMENT_EXTRA` warnings, and the check of the `grid` section's own keys (`CONFIG_UNKNOWN_KEY`), since core's key tree leaves `grid` open. Every other engine ignores the field, without a warning, as v12 did.
- **`ctx.warn` (D879).** An engine reports what it ignored or could not do through `ctx.warn`, which `mermaid` passes on every layout call and adds to `RenderResult.warnings`. Engines from before it still leave such warnings to `mermaid` (`LAYOUT_PIN_IGNORED`) or to a package extension (`ELK_RADIAL_NOT_A_TREE`).
- `ctx.config` is the render's resolved config (M3.5, D153). A layout plugin reads its own fragment's keys there, for example `ctx.config.elk`, with the fragment's defaults merged in.
- Text output (`format: 'ascii'`) always lays out with core's own `layered` and the cell profile (D179): `mermaid` never loads or runs another engine (or a layout loader's extension) for it, whatever `layout` names and even when a loader replaced `layered` or `dagre` for SVG, and says so with one `ASCII_DROPPED` warning (`feature: 'layout'`) instead of `ELK_NOT_INSTALLED` or `LAYOUT_UNKNOWN`. No other engine honours `grid`.

**`tree` (M4, D280–D285, R-LAYOUT-8).** A second first-party engine at its own subpath, `@mermaid-js/core/layout/tree` (never re-exported from `@mermaid-js/core/layout`). `mermaid` loads it lazily, so it is outside the R-PERF-8 core closure (`core-chunks.spec.ts` checks that it is in a chunk of its own). It draws a two-sided tidy tree: the root in the middle, its first branches to the right and the rest to the left, cut where the two sides' heights are closest (D283, the reference implementation's split, earlier cut on a tie); each side is a tidy tree whose levels run outwards (the left one mirrored). Each subtree takes a band across the flow, siblings' bands are stacked `spacing.node` apart in source order, a parent is centred on its first and last child, and a child sits `spacing.rank` out from its parent (wider when an edge label needs it), so nothing overlaps by construction and the work is linear. A tree edge leaves its parent on the side facing the child and enters the child's near side (two `axis: 'h'` points; curving is the renderer's job). Input that is not one tree (D285) is laid out as a spanning forest: a node's tree edge is its first incoming edge in source order, a cycle is rooted at its first node, the trees are stacked down the page with their roots in line, and every other edge runs straight between the two boxes' borders. A group gets its content's bounds plus padding (placement ignores groups, so a group whose members are not next to each other in the tree encloses non-members); an empty one is stacked below everything. A tree-edge label widens its level's gap and has its height reserved in its parent's band. `direction` is returned unchanged; `availableWidth`, `routing` and `grid` are not used. Only plugins whose `layoutEngine.default` is `tree` reach it, unless the integrator registers a `tree` loader. That gate is `tree`'s alone: `compass` (D326, D502) and `swimlane` (D533, D535) are lazy first-party engines too, and any graph type may select them by name. Only a type whose plugin declares a `swimlane` lane part (`layoutParts`, today flowchart alone) draws lanes; any other keeps the placement and warns `SWIMLANE_LANES_NOT_DRAWN` (D862).

**`compass` (M5b, D326–D329, D501, D502, R-LAYOUT-9).** A third first-party engine at its own subpath, `@mermaid-js/core/layout/compass`, loaded lazily like `tree` and checked by `core-chunks.spec.ts` to be a chunk of its own. It is the reference implementation's grid placement and pixel pass, ported (D326): every node takes a cell, an edge's named sides put its target in the cell beside its source (a bend one step along each side, like sides stacked across), `align` hints are placed before edges and like-side edges last, a link is lifted to the lowest common container, each group is laid out alone innermost first and held as a rigid block, fan-in lines up with the median, and disconnected parts pack into near-square rows. The pixel pass ranks away empty rows and columns, sizes cells from the node boxes and edge labels, insets groups for their `padding` and title, and routes each edge orthogonally between the sides it names (straight, one bend, or around). It reads D501's optional fields: `LayoutEdge.sides` (where an end has none, `direction` gives it: `LR` right to left, `RL` left to right, `TB` bottom to top, `BT` top to bottom, D327), `LayoutEdge.border` (the end meets the border of its node's group; `validateLayout` checks it there), `LayoutGraph.align`, and `LayoutNode.anchorY` (the line `left`/`right` ends meet; a row's nodes line up on it, the middle by default). An edge end may also be a group, whose block it then places. Lengths come from one metrics table with v12's `iconSize` 80 and `padding` 40. It is deterministic by construction (integer grid, no randomness, no clock). `direction` is returned unchanged; `spacing`, `routing`, `availableWidth` and `grid` are not used. Any graph type may select it by name (D502): the registry keeps lazy first-party engines that any graph type may select in one named set, `PEER_LAYOUTS`, one row per engine, and D285's gate applies only outside it.

**`grid` (D879, R-LAYOUT-10).** A fourth first-party engine at its own subpath, `@mermaid-js/core/layout/grid`, loaded lazily like `compass` and outside the R-PERF-8 closure. It is v12's `layout: grid`, re-implemented (D16) and ported in steps (spec mermaid-js/mermaid-v13#1648): each node and group takes the row and column track its placement names, ordered tracks local to its direct parent group; one-axis placements take the first free cell; the rest fill row by row; shared cells stack. Direction does not turn the grid. Its options are the `grid` config section (v12's twelve keys), whose defaults the engine applies itself, since they are not in core's resolved config. It is in `PEER_LAYOUTS`, so any graph type may select it by name. The engine calls `resolvePlacements` first. Each container's tracks are sized from the boxes in them, and the gap between two neighbouring tracks widens for a labelled edge across it; a group's insets are its padding (at least `grid.containerPadding`), v12's routing gutter and its title's band. A bad coordinate and conflicting vertical alignments in one cell reject the render with a `MermaidError` (`GRID_INVALID_COORDINATE`, `GRID_CELL_ALIGNMENT_CONFLICT`). The router (D877) gives each edge a route at right angles through no node, no group that holds neither of its ends and no group title: a search over one sparse lattice of lines through the free space (coarser lines where it would have more than 50,000 crossings), with ports and lanes of their own for parallel and reverse edges, geometric self-loops, and a second pass that moves routes off other edges' labels and warns `GRID_ROUTE_THROUGH_LABEL` once when one is left on a label. Its budget counts expanded search states, never time. When the budget is spent, or the lattice would have more than 300,000 crossings, the edges left get a direct route and the engine warns `GRID_ROUTE_BUDGET_EXHAUSTED` once; where an edge has no route at all, the render rejects with a `MermaidError` whose diagnostic is `GRID_ROUTE_NOT_FOUND`. The engine sets `LayoutModelEdge.curve` and `radius` on every edge from `grid.curve` and `grid.edgeCornerRadius`, with v12's defaults, and warns `CURVE_UNKNOWN` for an unknown curve; every graph renderer draws a model edge's `curve` and `radius` over its own (D878). `grid.lineHops`' default, `arc`, is applied by core's hop step.

**ELK (M3.5, D171–D174).** `@mermaid-js/layout-elk` is the optional ELK engine (§12.1). It keeps v12's name and nine layout names: `elk` and `elk.layered` (ELK layered), `elk.stress`, `elk.force`, `elk.mrtree`, `elk.sporeOverlap`, `elk.box`, `elk.rectpacking`, `elk.radial`. It changes no default (D127, R-LAYOUT-7).

- **Synchronous (D172).** elkjs's bundled build lays out synchronously behind a `setTimeout`; the package calls its dispatcher in-process (`layoutSync`, no worker, no timer), so the engine is an ordinary `LayoutEngine` and `renderSync` works after `prepare()`. elkjs (0.12.0, v12 develop's version) loads with the engine, only for a diagram that names an ELK layout. Its GWT `$H` hash counters differ run to run and are never read.
- **Adapter (D174).** A port of v12 develop's `LayoutData → ELK graph` mapping, from `LayoutGraph`: each edge lives in its ends' common ancestor; a group with its own `direction` is laid out on its own (`SEPARATE_CHILDREN`) unless an edge crosses it, which puts every group on the way under `INCLUDE_CHILDREN`; v12's fixed options; title bands reserved as a minimum size; end labels grown by their marker. Read-back uses root coordinates; an edge an algorithm leaves unrouted runs straight between the borders, and only `layered` places edge labels. Every `elk.*` key, the presets and the `straightenEdges`, `orientFeedbackEdges` and `keepEntryNodeOnTop` passes are ported with v12 develop's defaults. Parity is with v12's options and DDLT invariants, not its pixels. Spacing comes from `LayoutGraph.spacing`.
- **Not applied (D174).** `LayoutGroup.algorithm` (flowchart `id@{ algorithm }`) reaches the engine as written, but the group is laid out with the diagram's algorithm; `mermaid` warns `ELK_ALGORITHM_IGNORED` once per render when an ELK engine lays the graph out (never alongside `ELK_NOT_INSTALLED` or `LAYOUT_UNKNOWN`, where `layered` draws every group). `MODEL_ORDER` cycle breaking is left off a group ELK lays out with its parent (elkjs 0.12 throws there).
- **Warnings.** The engine has no warning channel: it notes what it could not do (`elk.radial` on a graph that is not one tree, with a cycle, a node with two parents, more than one tree or a subgraph, drawn with `layered`: `ELK_RADIAL_NOT_A_TREE`) and the package's extension turns the notes into warnings in `postLayout`. `ELK_NOT_INSTALLED` (an ELK name with no ELK engine registered, D173) and `ELK_ALGORITHM_IGNORED` come from `mermaid`, which is allowed to name the package; core names no plugin (D153).
- **`lineHops`** is drawn by core's shared edge-path step (D537), as for every diagram: `elk.lineHops` (default `true`) is ELK's override of the shared top-level `lineHops` key whenever an ELK layout lays the diagram out. Core reads an engine's override from the config section the layout name starts with (`elk` for `elk.stress`), so it never names the package. The package has no `postRender` hook, so ELK renders keep the stream writer.
- **Line hops (D537, #78).** `@mermaid-js/core/layout/hops`, a core subpath that `mermaid` imports statically (D672: hops are part of core; D537 had them in a lazy chunk. They are off by default, D689), holds `hopPaths(paths, style)`, a pure function over the path data of edges drawn in one coordinate frame (v12's rules: a horizontal run gives way to a vertical one, otherwise the later edge; radius 6; straight runs only; corners keep their rounding; a line keeps its data unless a hop is drawn on it), the precedence (`hopStyle`) and `lineHops`, the draw step's writer wrapper for a render. Every edge-drawing diagram draws its edge lines through `SvgWriter.outline('edge', 'path', …)` (D302), or, where they stay plain in every look (block, C4, architecture: D301, D447), through `SvgWriter.plainEdge(attrs)`, which writes exactly `leaf('path', attrs)` and never asks an outline drawer (#655): the wrapper (`hopWriter`) passes every call straight through, notes each edge line's path data and frame (the space under the nearest `transform`), and its `finish` puts the hopped data into the finished markup, each line looked for after the one before; with fewer than two lines it changes nothing. It wraps the writer `drawDiagram` draws with (its `edges` argument), stream or tree, never the plugin. Known limits: `postRender` hooks see the lines before their hops; a line an outline drawer redraws (hand-drawn) has no hops; a path whose data equals an edge line's, drawn before it, may be taken for it. `renderSync` draws hops with nothing to preload, and `lineHops` is no layout name (`layout: lineHops` is `LAYOUT_UNKNOWN`). `hopStyle` decides: a top-level `lineHops: false` the author set turns hops off; else the key of the section the layout name starts with (`elk` for `elk.stress`) the author set, the top-level key the author set, that section's default, then the shared default, `false` (D689; D672 had `true`). Only `false`, `true`, `arc` and `gap` count as set. The `swimlane` section's defaults resolve in core (`swimlane.lineHops: arc`), as a layout plugin's fragment defaults do (`elk.lineHops: true`).

### 6.3 Text output: unit profile, grid and the text-grid kit (M2, D76–D87)

**Unit profile (D77).** A cell measurer alone does not give a layout in cells: the graph builder and the engine also use length constants. Every one of them comes from an injected `UnitProfile`, carried in `RenderContext.units` next to `measurer`:

```ts
interface UnitProfile {
  readonly id: 'px' | 'cell';                  // part of the determinism key (R-ARCH-6)
  readonly pxPerUnit: { x: number; y: number }; // px: 1 × 1; cell: 8 × 16 (converts px config values)
  readonly builder: {                           // read by the diagram's graph builder
    nodePad: { x: number; y: number }; groupPad: number; titlePad: number;
    labelPatch: { x: number; y: number }; headRoom: number; wrapWidth: number; edgeWrap: number;
    spacing: LayoutSpacing; minSpacing: LayoutSpacing; diagramPadding: number; // defaults, minimums
  };
  readonly engine: LayoutMetrics;               // passed through LayoutGraph.metrics
  readonly grid?: number;                       // grid quantum, 1 for cells
}
interface LayoutMetrics {                       // today's layered constants; px values are the current ones
  portPitch: number; minPitch: number; portSep: number; trackMargin: number; trackPitch: number; trackSpread: number;
  levelMargin: number; levelPitch: number; levelLead: number; levelClear: number; levelTouch: number;
  snap: number; bendSnap: number; leanClear: number; fan: number; loop: number; loopGap: number;
  loopLabel: number; corner: number; turnBreakpoint: number;
}
```

- `LayoutGraph` gains `metrics?: LayoutMetrics` (defaults to the px values, so callers that don't pass it keep today's output) and `grid?: number`. With `grid` set, the engine rounds node centres, box edges, ports and tracks to whole multiples of it; odd and even box widths are handled so the box edges, not the centre, land on the grid. In grid mode each edge end gets its own cell on its side, off the corners and at a port pitch of 2; a side with more ends than that grows (wider for top and bottom, taller for left and right) and `LayoutModel` reports the grown size. Ends are never bundled (D140). The builder pre-sizes boxes from edge counts per side so growth is rare.
- The px profile reproduces today's numbers exactly: introducing it must not change one SVG byte.
- Shape geometry: with the px profile the builder sizes nodes with the flowchart's `shapeSize`; with the cell profile every shape is a text-form box (label + 2·`nodePad.x` + 2 wide, lines + 2·`nodePad.y` + 2 high), because the text forms (D82) are all boxes. This is the one place the builder branches on `units.id`.
- Config px values (`nodeSpacing`, `rankSpacing`, `wrappingWidth`, `diagramPadding`) are divided by `pxPerUnit` and clamped to a minimum (node spacing ≥ 2, rank spacing ≥ 3 cells).
- Cell profile, `ascii.padding: 'compact'` (default): node box label + 4 wide × lines + 2 high; node spacing 2, rank spacing 4, edge spacing 1; label patch label + 2; group padding 1; title band 0 (the title sits on the top border); head room 1. `'roomy'` gives mermaid-ascii-like spacing (box padding 1 each way, gaps of 5).

**Drawing (D76).** A diagram that supports ASCII draws in its `ascii` hook with the text-grid kit in `@mermaid-js/core/ascii`:

| Piece | Role |
| --- | --- |
| `cellMeasurer` | `Measurer` over grapheme clusters (`Intl.Segmenter`): East Asian Wide/Fullwidth and emoji 2, combining marks and ZWJ 0; `metrics().lineHeight` = 1 (D81) |
| `Canvas` | rows × columns of cells; a wide grapheme takes its cell and a continuation cell; `toString()` trims trailing spaces |
| `GlyphSet` | `unicode` and `ascii` tables for lines (solid, dotted, thick), corners, tees, heads (`▲▼◄►`/`^v<>`, `●`/`o`, `✕`/`x`) (D79) |
| `junction(a, b)` | one lookup that merges any two line glyphs, heavy and dashed included |
| `snapRoute(points, grid)` | `RoutePoint[]` → cell polyline |
| `repairRoute` | A\* over free cells, Manhattan + turn penalty, for segments that hit a box, label, frame or another edge after snapping (D78) |
| `drawBox`, `drawText` | box forms (square, rounded, double side, `═` caps) and cell text |

Ported from mermaid-ascii's canvas, glyph, junction and cell-text code (MIT, attribution in headers and `THIRD_PARTY_NOTICES`); its placement, router and parser are not (research/mermaid-ascii.md §8.11).

**Flowchart `ascii` entry.** `@mermaid-js/diagram-flowchart/ascii` exports the hook. The manifest names it (`"ascii": "./dist/ascii.js"`) and lists `"formats": ["svg", "ascii"]`; `prepare` loads it only for `format: 'ascii'`. Pipeline: `prepare(model)` with `ctx.units = cellProfile`, `ctx.measurer = cellMeasurer`, `routing: 'stepped'`, `grid: 1` → layered engine → snap and repair → draw groups (outermost first, title on the top border), edges, edge labels on their longest straight segment, nodes through the shape → text-form table, front-matter title on line 1 → `Canvas.toString()`.

**Ownership and warnings (D82, D931).** With `styled: true`, the cell canvas records owners in draw order and translates them when trimming or embedding a drawing. Runs carry roles, optional series indices, validated author colors, bold and italic. The canonical text is identical in both modes. Each unrepresented feature produces one `ASCII_DROPPED { feature, astIds }` warning. Unsupported shapes produce `ASCII_SHAPE`, and unresolved routes produce `ASCII_ROUTE { astIds }` (D78). Width: `ascii.maxWidth` → `availableWidth` in cells; never cropped; `ASCII_TOO_WIDE` (D84).

**Config (`ascii` section, `x-mermaid` status `honoured` since M2):** `charset: 'unicode' | 'ascii'`, `padding: 'compact' | 'roomy'`, `maxWidth?: number`. Diagram text may set all three.

**Hooks (D86).** `postParse` and `postLayout` run; `LaidOut` gains `units: 'px' | 'cell'`. No `postRender` or `afterMount`. The DOM adapter stays SVG-only in M2.

**CLI (D85).** `packages/mermaid` gets a `bin` `mermaid`: `mermaid render [file|-] --format ascii|svg [--charset ascii] [--width N|auto] [--color never|auto|always] [--warnings]`, and, since D895, `mermaid font-table <font>`, which makes a `fontTables` entry (§5.1, §5.2) and loads its generator only when run. `cli.ts` gives `run` (`cli-run.ts`) Node's streams, files, `parseArgs` and Brotli, so both commands are also tested in the same process. `render` uses the table measurer, stdout output, diagnostics to stderr, exit 1 on error (a `--format` other than `ascii|svg` is a usage error) and 2 on `UNSUPPORTED_FORMAT`. `--charset` and `--width` are explicit text options (`TextRenderOptions.ascii`): they win over `ascii.*` from the diagram text. No runtime dependencies (R-PERF-2).

The CLI defaults to plain output. `--color auto` uses ANSI when stdout is a TTY and `NO_COLOR` is absent or empty. `--color always` also emits ANSI to a pipe. The host chooses the color mode independently of the diagram source and charset (D931).

**Tests (D83, D87).** `packages/conformance/ascii/` holds the 142 ported mermaid-ascii fixtures (`input.mmd`, `upstream.txt`, `expected.txt`, header metadata) and `ascii-divergences.json`; corpus-wide ASCII render properties in both charsets; a per-type report for the 15 KB gzip text-path target (D130) and a bundle test that an SVG flowchart never loads them.

**M2 work breakdown** (tickets under the M2 spec issue):

| # | Work item | R-ids | Depends |
| --- | --- | --- | --- |
| 1 | Grid-snapping prototype: cell-unit `LayoutGraph`s from the ported fixtures through today's engine with `stepped`, snap, report collisions (throwaway, answers how much repair is needed) | R-ASCII-1 | – (uses M1 code as is) |
| 2 | Port the 142 mermaid-ascii fixtures: `input.mmd` + `upstream.txt` + metadata, attribution, rejected/reinterpreted triage | R-ASCII-2 | – |
| 3 | `UnitProfile` + `LayoutMetrics` in core; px profile = today's constants; `RenderContext.units` | R-ARCH-3 | M1 #9, #11 |
| 4 | Layered engine reads `LayoutGraph.metrics` and honours `grid` | R-ARCH-3, R-ASCII-1 | 3, M1 #11 |
| 5 | Flowchart graph builder takes every constant from `ctx.units` | R-ARCH-3 | 3, M1 #14 |
| 6 | `core/ascii` kit: canvas, glyph sets, junction merge, box/text drawing, cell measurer | R-ASCII-6, -7 | M1 #2, #9 |
| 7 | Route snapping + repair router | R-ASCII-1 | 4, 6 |
| 8 | Flowchart `ascii` entry: shapes table, edges, labels, subgraphs, title, drop warnings | R-ASCII-1, -5 | 5, 7, M1 #8 |
| 9 | API: `format: 'ascii'`, `TextRenderResult`, lazy ascii entry, `ascii` config section, `UnsupportedFormatError` paths, `LaidOut.units` | R-ASCII-4, -5, -8 | 8, M1 #7, #15, #22 |
| 10 | Golden suite: our `expected.txt`, upstream structural check, `ascii-divergences.json`, corpus properties both charsets | R-ASCII-2, -9 | 2, 8 |
| 11 | `mermaid` CLI bin | R-ASCII-4 | 9 |
| 12 | Size budget + bundle test, generated type × format matrix, ASCII docs page | R-ASCII-5, -9 | 9, M1 #3 |

### 6.2 `layered` engine (`core/layout/layered`): port per O-7

O-7 is decided (2026-11-02): **port**. The reference implementation's layered layout is ported into core and owned by us, credited in the engine's header (D770). It is not a dependency on the reference implementation's package, because R-PERF-2 forbids runtime dependencies and the changes listed below (v12 config values, `minLen`, routes as data, determinism) need control over the code. The trade-off we accept: upstream fixes don't arrive for free and have to be brought over by hand.

This is a port of the reference implementation's `layout/layered.ts` and `layout/compound.ts`, with its credit (D770) and its ranked aesthetic-goal header kept:

- DFS cycle removal in declaration order;
- longest-path ranking with a balancing pass, giving labelled edges a middle rank;
- dummy nodes, capped;
- barycenter sweeps run both ways, keeping the order closest to the declaration;
- Brandes-Köpf placement;
- post-passes: spread, settle, snap, straighten, track assignment;
- compound layout: each group is laid out in its own direction and placed as a box with border ports; a crossed group inherits its parent's direction, as in v12; an edge between a group and its own member is laid out inside the group through a port on the group's own border (labelled ones, and all on the grid, run down from the group's top as #198 placed them);
- typed arrays and CSR adjacency throughout.

What changes in the port:

1. Config values (spacing, padding) come from `ResolvedConfig`, using v12's defaults (R-LAYOUT-6, P1). The reference implementation's constants don't apply.
2. `minLen` from `---->`-style edges is honoured, matching v12.
3. Edge routes are returned as data. Path strings are built in the renderer, so ASCII can reuse the routes.
4. `availableWidth` (opt-in) uses the reference implementation's `tighten`, then `turnToFit` (R-LAYOUT-5).
5. `LayoutEdge.sides` (D501) are hints (D327, D503, `layered/sides.ts`). After placement and routing, an edge is drawn again from its ends where a named side moves one of them. Each end goes onto its named side: at the side's middle where layered took another side, at `anchorY` down any named `left`/`right` side (so those edges are always redrawn), and otherwise where layered put it. A stub runs straight out: `corner` plus the start marker at the source, and `corner` plus `headRoom` plus the end marker at the target. Right-angle links then run from stub to label to stub, chosen by a small cost (nodes crossed and doubling back 9 each, a turn 1). Lanes are tried past the end boxes, then past any node the best path still crosses. Ranks, node order, boxes and labels stay. The drawing grows, and everything shifts, where a stub or lane reaches into the margin. Not redrawn: graphs without sides, edges whose ends the sides don't move, edges between a node and its own group, self-loops with both ends on one side, and the grid. `anchorY` must lie within its box's height.
6. `LayoutEdge.ports` (D794, `layered/ports.ts`) puts an end at an offset on a side of its node, fixed or `facing`. Before placement each end gets a side and is held (`tailDx`, fixed) at an offset across the flow, which crossing reduction reads, so a node's children follow its ports and the edges of a tree do not cross. A port on the side the flow leaves by is held at the port. One on a side along the flow (`left`/`right` in TB and BT) is held past that side, further out the further its row lies from the other rank (D840), and its route runs straight out of the side to there; the node is laid out that much wider, plus `corner`, so that no other box comes into its routes; one on the side the flow comes in by runs out of it and round. `facing` takes the flow's side in LR and RL; in TB and BT the rows of a node's facing ends split, the half furthest from the other rank to the left, and all go right when they reach one node. After placement, where the other end's centre disagrees with a facing end's side, the graph is laid out again with the sides it gives, up to 4 times (D841); the ends that share a port take one side, from the mean centre of their other ends (D828); in a handful of layouts a side still disagrees. In `assignTracks`, a piece of an edge with a port keeps half a track pitch from other pieces, end to end as well as side by side, so two ports' routes never share a track (#1540); other pieces keep the old tolerance. A port piece runs straight only when it is exactly straight; one less than `IN_LINE` across gets a track, so its route stays square (D828). Ends on groups, self-loops and the grid ignore ports. `honourSides` leaves an end with a port alone (`ports` wins over `sides`). Only `layered` reads ports: with any other engine `mermaid` warns `LAYOUT_PORT_IGNORED` once per render.

The engine is checked with DDLT-style tests on `LayoutGraph` fixtures captured from the corpus. They check validity (no overlaps, no NaN, groups contain their children) and crossing counts. Fixtures are produced by the v13 parser and table measurer, so they're always fresh.

## 7. SVG output (R-SVG-*, R-SEC-2, D6, D35)

### 7.1 SvgWriter: reading of D35 and D52

D35 says plugins return an "SvgNode tree" so escaping is guaranteed, and D52 adds a `postRender(svgTree)` hook that edits that tree before serialisation. A tree of objects costs allocations on large diagrams, while the reference implementation's string building is a large part of its speed. This design keeps both guarantees with one writer API and two backings: **[ADR-3]**

- Plugins always write through a **typed writer**, the *only* way to produce markup.
- When no `postRender` hook is registered (the common case), the writer **streams** straight into a string buffer.
- When a `postRender` hook is registered, the same calls build a **compact tree** (flat parallel arrays: tag, attribute slice, parent, first child, next sibling), wrapped by an `SvgTree` view with `find`, `setAttr`, `append` and `remove`. Hooks edit the tree through that view, which accepts only allowed tags and attributes, and then the tree is serialised.

Both backings produce byte-identical output for the same calls; a test runs the corpus through both.

```ts
interface SvgWriter {
  open(tag: AllowedTag, attrs?: Attrs): void;        // AllowedTag = 'g'|'path'|'rect'|'circle'|'ellipse'|'polygon'|'line'|'text'|'tspan'|'a'|'title'|'desc'|'image'
  close(): void;
  leaf(tag: AllowedTag, attrs?: Attrs): void;
  text(content: string): void;                       // always escaped
  label(box: LabelBox, x: number, y: number, attrs?: Attrs): void;
  path(): PathBuilder;                               // numbers formatted via num(); returns d-string token, not a raw string
  linearGradient(g: LinearGradient): GradientRef;    // a user-space gradient (D391), as url(#…) paint
}
type Attrs = Partial<Record<AllowedAttr, string | number | ThemeRef | SafeUrl>>;
```

- Tag and attribute names are compile-time unions taken from the security allow-list, which is the same list R-SEC-2 tests. A plugin cannot emit `<script>`, `on*` or `foreignObject`, because those types don't exist. What an extension's `afterMount` does to the mounted DOM is outside core's output and is that extension's responsibility (D694).
- Values are escaped in `finish`. URLs must be `SafeUrl`, a branded type produced only by `checkUrl()` (R-SEC-4). Colours from user styles must be `SafeColor`, produced only by the style allow-list (R-SEC-3).
- Output is a string buffer. `num()` uses integer-table formatting to 2 decimals, the fast-path escape is taken from the reference implementation, and there are no `<defs>` or `<marker>`: arrowheads are inline paths, so no ids are needed.
- Gradients are the writer's own, the one exception to "no `<defs>`, no ids": `finish()` writes one `<defs>` as the root's first child, holding the render's gradient (D182, `<scope>-gradient`, `objectBoundingBox`, written only when an outline refers to it) and then any user-space gradients a renderer asked for with `SvgWriter.linearGradient({ x1, x2, y?, from, to })` (D391). That call returns the `url(#…)` paint for `fill`/`stroke`; the element is `gradientUnits="userSpaceOnUse"`, numeric `x1`/`x2`, `y1 = y2`, two stops, with the id `<scope>-g-<FNV-1a of the written ends and stops>`, so equal gradients share one element and two renders (different id prefixes) never share an id. `assertInert` accepts exactly those two shapes, ids in the render's scope, and references only to declared ids. `mix-blend-mode` is kept with `normal` and `multiply` only (D392): `checkStyle` writes it as the shape's `style` (it is not a presentation attribute), `styleText` and `assertInert` refuse any other value.
- Element ids: only `${idPrefix}-title` / `-desc` (R-A11Y-1), and the root's `id` when the integrator passes one (`render(id)`, `options.id`; never on an embedded block's root; D922). Everything else uses `data-id`, `data-ast` (§4.2) and classes (R-SVG-2, -3).
- Links (R-SVG-4, D62): `<a href>` takes a `SafeUrl`. The v12 `target` (`_self`, `_blank`, `_parent`, `_top`) is kept; any other value is dropped with a warning, and `_blank` always adds `rel="noopener noreferrer"`. The URL check follows `securityLevel` (§10).

### 7.2 Document root

```
<svg xmlns=… id="{id}" viewBox=… width=… role="img" aria-roledescription="flowchart" aria-labelledby="{p}-title" aria-describedby="{p}-desc"
     class="mermaid mermaid-flowchart" data-mermaid-version="13.x"
     style="max-width:{w}px; --_pf:var(--mermaid-primaryColor,#ECECFF); …only aliases actually used…">
  <title id="{p}-title">…</title><desc id="{p}-desc">…</desc>
  <g class="clusters">…</g><g class="edgePaths">…</g><g class="edgeLabels">…</g><g class="nodes">…</g>
</svg>
```

- Group class names follow v12 (`nodes`, `edgePaths`, `edgeLabels`, `clusters`, `node`, `edge`, `cluster`, plus user `classDef` classes) where possible. This reduces breakage for integrators who style or query the SVG (P1). The element structure may change, but only for a stated reason (for example, inline arrowheads instead of `<marker>`). Each change and its reason is listed in MIGRATION.md.
- `useMaxWidth` keeps its v12 meaning (R-SVG-7).

## 8. Theming (R-THEME-*, D20, D39)

### 8.1 Model

```
themeVariables (config)  ──►  ThemeSpec  ──►  root style aliases  ──►  elements reference aliases
  base vars (≤ 8)             { base: {…},       --_pf: var(--mermaid-primaryColor, #ECECFF);
  + any explicit override       derived: {…} }    --_pb: var(--mermaid-primaryBorderColor,
                                                    color-mix(in srgb, var(--_pf) 85%, black));
```

1. **Built-in themes**: **all 11 v12 themes are kept** (R-THEME-6, R-THEME-7 Must; O-2 resolved 2026-11-02). 13.0 ships the redux family (`redux`, `redux-color`, `redux-dark`, `redux-dark-color`; D151) and `classic`, `classic-dark` (v12's `default` and `dark`, D909), `forest`, `neutral` and `base`. Two themes are new in v13 and take the names `default` and `dark` (D909): `redux-color` and `redux-dark-color` with an indigo node and navy text, in a family of their own, `indigo`. The remaining v12 themes, `neo` and `neo-dark`, are in core since M3.5 (D180–D189), with the neo gradient (D182). Each theme is a `ThemeSpec` data file: a table of base values plus a derivation table, not a class with khroma code. Adding a theme is cheap, so all of them live in core. Each is its own lazily imported file, so an unused theme costs no bundle size. **`default` is the default** when no theme is set (R-THEME-6, D909, replacing D151's `redux-color`).
   - A `ThemeSpec` also carries **shape tokens**, not only colours: stroke widths, corner radii, font weights and sizes, and spacing steps. Diagram renderers read sizes from these tokens instead of hard-coding them, so every diagram type rendered in redux looks like one family (R-THEME-11). Tokens are exposed as CSS variables like the colours (`--mermaid-strokeWidth`, `--mermaid-radius`, …).
   - The redux palette and tokens are taken from the v12 redux themes (`redux`, `redux-dark`, and their colour variants), so P1 applies to them like the others.
   - Every difference between the redux and classic theme families is theme data (D152): palette (`borderColorArray`, `bkgColorArray`), arrowhead size and gap, shape padding and `dropShadow`. The redux themes carry v12 `look: neo` geometry, the classic themes v12 classic geometry, and no renderer checks a theme name or a look. `look` itself is removed (D153). Geometry tokens are read as numbers at render time because they feed layout; values are in MIGRATION.md, Theme geometry.
2. **Derivation rules** are expressions in a tiny DSL: `mix(primaryColor, black, 15%)`, `contrast(primaryColor)`, `invert(…)`. Each rule compiles to two things: a CSS expression (`color-mix(in srgb, …)`, or relative colour syntax for `contrast`/`invert`), and a JS-computed fallback value, from the same formula in `core/theme/color.ts` (sRGB mixing, WCAG luminance; about 1 KB). Using `in srgb` means the JS fallback and the browser result are **numerically identical**, so `deterministic` output stays exact.
   - **Live contrast (R-THEME-4).** `invert(a)` is `color(from a srgb calc(1 - r) …)`. `contrast(bg, a, b)` reads bg's WCAG luminance in the browser (`color(from bg srgb-linear …)`, exact WCAG weights) and compares it with thresholds precomputed from the two inks (AA either side of a, and the midpoint where a's ratio beats b's), so the ink flips when a host overrides the background's base variable. Nested `contrast()` rules on the same background (#1360, e.g. D713's `contrast(bg, textColor, contrast(bg, #000000, #ffffff))`) compose their luminance partitions into one live expression (up to four pieces / three thresholds in `r`, `g`, `b`). Equal to the JS choice except within 1e-9 of a threshold. **Limits:** CSS can't pick between two *live* non-`contrast()` colours, so leaf inks are the theme's resolved values (a host override of `--mermaid-textColor` doesn't reach `nodeTextColor`; set that variable directly), and bg's own alpha is ignored (JS composites it over `background`). Relative colour syntax is in every evergreen engine of the last two years (R-ARCH-8); an older engine drops the declaration.
   - **Palette slots, `literal()` and `inline()` (D332).** A rule reads a palette slot (`cScale3`, `bkgColorArray2`, `borderColorArray0`) as its literal colour, `currentColor` past the end; `seriesColorArray<n>` reads the entry as the theme wrote it, CSS included, and an entry the theme leaves out (slots 0–19) as v12 theme-base derives it from the base colours, so a theme with only base colours and a family fills every series. Likewise a theme that leaves out `cScale`, `cScaleInv`, `cScaleLabel`, `git`, `gitInv` or `gitBranchLabel` gets v12 theme-base's derivation over its own base colours (hue steps darkened by 25, 75 under the author's `darkMode`; `baseScalesFor` in `core/theme/specs/scales.ts`), and an inverse whose palette the theme writes inverts that palette; every built-in theme writes all six. `literal(x)` writes x's computed colour with no CSS variable, for v12's hue turns. `inline(v)` writes v as the theme wrote it (its value or rule, never the author's override of v), with no alias of its own, and `inline(v, b)` gives b where the theme did not write v. They let a diagram's table read the shared inputs (§8.3) byte-identically (D339). Examples: `v13/docs/agents/port-diagram/theming.md`.
3. **Matching v12's colours.** v12 derives with khroma's `darken`/`lighten`/`adjust` in HSL. A `color-mix` in sRGB doesn't reproduce those exactly. Rules are chosen to resemble v12's derived colours, with values from `mermaid@12` as the reference. There is no automated colour-match test: all diagrams, colours included, are reviewed by hand at the end of the process. Exact equality isn't required (P2), but resemblance is (R-THEME-6). WCAG AA contrast (R-THEME-9) is still checked automatically, because that is a requirement in its own right. **[ADR-4]**
4. **Precedence when resolving**, lowest first: the shared light or dark rules (`LIGHT_RULES`, `DARK_RULES` in `core/theme/spec.ts`) with the diagram table's `rules.light`, and its `rules.dark` under a dark theme or `darkMode`; the theme spec's `rules`; the table's family rules for the spec's traits; plugin fragment rules (§12.1). The spec's `values` and `tokens`, and the family's, beat every rule. A `themeVariables` key set explicitly by the author beats them all: it is used as a literal fallback, and the CSS var still wins. The CSS variable name is always `--mermaid-<v12 name>` (R-THEME-2), whether core or a diagram owns the variable.
5. **Alias layer:** short private aliases (`--_pf`) keep output small, and only the aliases actually used are written to the root (from the reference implementation).
6. **`theme: 'auto'`** (Could): emits a `<style>` containing only `@media (prefers-color-scheme: dark){ svg[data-p="{p}"]{ --mermaid-…: … } }` from the dark spec. The allow-list test permits `<style>` only for this custom-property sheet (with `theme: 'auto'`) and the single fixed `prefers-reduced-motion` rule on flowcharts with `step` edges (D948).
7. **Traits and diagram tables (M5a, D331).** A `ThemeSpec` declares two traits, `dark` and `family` (`classic`: default, dark, forest, neutral, base; `redux`: the four redux themes; `neo`: neo, neo-dark). A diagram's own variables are not in core: they live in its plugin's `theme` table (§12.1), which loads with the diagram chunk. `api.ts` passes the loaded plugin's table to the resolver; tests and tools use `createTheme(spec, { diagram })`, and an error SVG passes none. A table keys its entries by family and the dark trait, never by theme name, so a theme that declares a family themes every diagram, present and future, with no diagram variable of its own. Dependencies run one way (D331; the check is in §12.1).
   - **Nested sections (D335, D540).** A table's `section` names v12's nested `themeVariables` key, and each variable's `nested` names its key there, mapped one by one (`themeVariables.packet.startByteColor` → `packetStartByteColor`). The flat name wins; an unknown nested key is ignored (R-CONF-5).
   - **Cache (D336).** A theme with no author overrides is built once per spec, `auto` dark spec, diagram table and fragment-rule table, so an installed extension no longer turns the cache off.

### 8.2 Non-browser consumers

`fill="var(--_pf)"` works in browsers. resvg, librsvg, Inkscape and some image proxies don't resolve CSS variables. This design adds `output.cssVariables: false` (integrator option), which emits the computed literal colours instead. The output is then still themed, but can't be re-themed by host CSS. The default is `true`. **[ADR-4]**

### 8.3 Inventory (O-1)

The vocabulary is split by owner (D331). Core's `packages/core/src/theme/vocabulary.ts` holds the shared vocabulary: the base variables (R-THEME-5), tokens, palettes, every row that core or two or more diagram types read, D337's compatibility rows and the shared inputs below. Each diagram package that owns variables lists them in its `src/theme/vocabulary.ts`, in core's shape plus the nested key (D540); a row another type reads belongs in core. `pnpm gen:theme` (`tools/gen-config`) writes each owner's runtime table (`src/theme/generated/variables.ts`: alias and kind, no `usedBy`) and one doc, `v13/docs/theme-variables.md`, which gives each diagram variable's value in every theme, resolved through the traits. It fails when a name, alias or nested key repeats across owners (D337). The used-by, direction and resolution specs cover every table, and the resolution spec adds a twelfth theme of base colours and a family. Only core's table is in the `mermaid` entry's static closure: `packages/mermaid/src/cdn-build.spec.ts` fails if a name from any package vocabulary is there (R-PERF-8). Until a diagram is ported, its variables are accepted but unused (R-CONF-5). Numbered palettes (`pie1…12`, `git0…7`, `cScale0…11`) become `--mermaid-pie1` and so on, each derived from base variables in the same way.

**Shared inputs (D332, D541).** Values each theme writes that name no diagram, for a diagram table to read where the family and dark traits do not separate the themes. Today: the palettes `seriesColorArray` (series colours in slots 0–11, their tints in 12–19) and `plotColorArray` (D381); `scaleLabelColor` (v12's name, the label ink of `cScaleLabel`, D334); `headingTextColor`, `seriesTextColor`; `mutedBkg`, `mutedBorder`; `linkInkColor`, `lineTextColor`; `softBorder`, `frameBorder`; `badgeBkg`, `badgeTextColor`; `calloutBkg`, `calloutTextColor`, `calloutBorder`; `rowBkg`, `rowAltBkg`; `linkLabelBkg`; `nestedBkg`; `canvasBkg`, `canvasLineColor`, `canvasTextColor`, `canvasItemBkg`, `canvasItemBkg3`, `canvasNodeBkg`; `guideLineColor` (D656; `bandBkg` was removed by D726). Their rows, each with a comment saying what it means, are in core's `vocabulary.ts`; their shared rules are in `LIGHT_RULES` and `DARK_RULES` (`core/theme/spec.ts`), so they resolve in every theme; their values are in the theme specs (`core/theme/specs/`). A table reads them with `inline()` or a slot read (§8.1), and a whole palette through a `palette` variable of its own whose rule names it (D545). `D332_INPUTS` (`packages/conformance/src/diagram-themes.ts`) lists all but `scaleLabelColor`, and the neo and neo-dark oracles leave those out of the v12 comparison. A port adds an input only when its value means something to more than one diagram and no family or dark entry can carry it, in the spec that first needs it (D541); otherwise it writes a family entry, or a family-rule approximation listed in its oracle's `DIFFERENCES`. A new input joins `D332_INPUTS` and this list. The `git`, `gitInv` and `gitBranchLabel` palettes are shared rows, not inputs: gitGraph and mindmap read them under v12's names.

## 9. Configuration (R-CONF-*, D22, D42)

- **Schema stays the source of truth:** `config.schema.yaml` is moved to `packages/core/schema/` and keeps every v12 key except the removed ones (R-CONF-1). `config.type.ts` is still generated from it.
- **Defaults are split by owner:** `tools/gen-config` writes the top-level defaults into core and each diagram section's defaults into its package. A flowchart bundle doesn't carry the defaults of 30 other diagrams.
- **Resolution:** `resolveConfig()` deep-merges in v12's order: defaults → initialize → front matter → directives (R-CONF-3).
  - The secure-key filter is applied to front matter and directives.
  - Unknown and removed keys go to `ctx.warn` (R-CONF-2).
  - This replaces v12's per-call deep cloning, the cost #8635 measured.
- **Lifecycle: resolved early, then frozen.** Config is settled before the diagram body is parsed: `preprocess` extracts front matter and `%%{init}%%` directives, `resolveConfig` merges them (plugin section defaults included, once detect has named the plugin) and deep-freezes the result. From that point it is read-only for the rest of the call:
  - Parse, layout, render and every hook receive the frozen object through `ctx`. Nothing downstream can write config: no `setConfig` / `updateSiteConfig` from diagram code, as v12 allowed.
  - Frozen means shared by reference, never cloned per stage or per call: reads are plain property reads, and a hostile or buggy plugin cannot change what later stages see.
  - `prepare` caches the frozen config with the parse result; `renderSync` reuses it, keyed on text plus the defaults snapshot.
  - `initialize()` swaps in a new frozen defaults object instead of mutating the old one, so a render already in flight keeps the snapshot it started with.
- **Integrator-only options** never come from diagram text: limits, measurer, `deterministic`, `output.cssVariables`, `idPrefix`, `securityLevel`, link schemes (R-SEC-5, R-SEC-6).
- **Config reference doc (R-CONF-4, D60):** generated from the JSON schema alone. Each key in `config.schema.yaml` carries an `x-mermaid` annotation: `{ status: honoured | ignored | pending | removed | moved, since?: '13.0.0', movedTo?: '@mermaid-js/plugin-interactions', replacement?: string, reason?: string }`. CI fails if the generated doc is stale or a key has no annotation. MIGRATION.md's config section is generated from the same data. Click-callback keys are `moved` to the interactions plugin (R-CONF-1).

## 10. Security (R-SEC-*)

| Threat | Control | Where |
| --- | --- | --- |
| Markup injection via labels | Labels are text runs and every value is escaped by the writer. Core has no HTML mode. The optional HTML labels plugin puts HTML into the mounted DOM only, sanitized by DOMPurify (D694). | §5.3, §7.1 |
| Script / event handlers | Tag and attr unions exclude them; property test over corpus + ported v12 XSS pages | §7.1, R-SEC-2 |
| CSS injection via `style`/`classDef`/`linkStyle` | Property allow-list; values matching `url( expression( javascript: @import image-set /* [<>{};\\]` are dropped; output as presentation attrs (`SafeColor`, `SafeLength`) | `core/svg/style.ts` |
| Malicious links | `checkUrl`: control-char/entity stripping (port of the `sanitize-url` logic), scheme allow-list on raw + decoded form, `//host` blocked; `_blank` gets `rel="noopener noreferrer"`. `securityLevel` has three levels (D854). `strict`, the default, and `loose`: http, https, mailto, relative. `stricter`: relative only. `antiscript`, `sandbox`, the retired `default` and any unknown value resolve to `strict` with one `SECURITY_LEVEL` warning (R-SEC-4, R-SEC-6) | `core/svg/url.ts` |
| Animation | The animation elements are `<animate>` and `<animateMotion>`. `<animate>` targets `stroke-dashoffset` or `opacity`, with numeric `from`, `to` and `dur`, or a `values` list of finite numbers, monotonic `[0, 1]` `keyTimes`, `calcMode="linear" \| "discrete"`, and `repeatCount="indefinite"`. `<animateMotion>` takes a checked `path`, numeric `dur`, unit-interval `keyPoints`, monotonic `[0, 1]` `keyTimes`, `calcMode="linear"`, and `repeatCount="indefinite"`. Neither element can target `href` or carry `begin` or an `on*` event (D606, D948) | `core/svg/allowlist.ts`, `core/svg/inert.ts` |
| Extension plugins (`postRender`) | The `SvgTree` view only accepts allowed tags, attributes and branded values, and the allow-list check runs after all hooks (R-PLUG-2) | `core/svg/tree.ts` |
| Click callbacks | Not in core output. The interactions plugin binds them in the DOM after mount, only when the integrator installed it and set `securityLevel: 'loose'` (D554); diagram text cannot do either (R-PLUG-9) | `plugin-interactions` |
| Theme-variable injection | `safeColor`: charset + function allow-list (`rgb hsl lab oklch color-mix light-dark var(--mermaid-*)`) | `core/theme` |
| Resource use (reliability, not a security threat; see below): input size, edges, nesting, output size, layout work | Limits in `RenderContext`, integrator-only; `RangeError` → `LIMIT` error. `maxLayoutWork` (default `MAX_STEPS`) caps the steps of a layout loop the text can make long, counted, never timed (D542; gantt's scheduling day walk) | `core/limits.ts` |
| Resource use (reliability, not a security threat; see below): slow regular expressions | Linear scanners; regex lint; stress suite (50k runs, 1000-deep nesting, unclosed constructs) | parser kit |
| Prototype pollution | YAML/JSON merge skips `__proto__`, `constructor`, `prototype` | `core/config` |

**Denial of service is outside the threat model** (D939, amending D31 and D542). A diagram that is slow, hangs, loops forever, takes a slow path through a regular expression or uses too much memory is a normal bug, reported as a public issue. The six limits (`maxSourceLength`, `maxEdges`, `maxNodes`, `maxDepth`, `maxOutputLength`, `maxLayoutWork`) and the fuzzing of R-SEC-7 stay enforced as reliability guardrails, a defence in depth, and are not security boundaries: a slow diagram inside the limits is a bug. `limits` stays in `INTEGRATOR_ONLY_KEYS`, because diagram text that changes an integrator-only key is a config escalation, which is a vulnerability whatever the key. An integrator for whom a hang is a risk renders in a worker or a subprocess with a timeout (`packages/docs/community/security.md`).

Integrators should not need a sanitizer either (R-SEC-1, D61): the output is meant to be safe to insert as-is. This claim is verified before the first alpha (A-3): an external security review, the v12 XSS/GHSA corpus and fuzzing green, and a threat model covering plugins, theme variables, links and (if A-1 lands) image URLs.

## 11. Errors (R-ERR-*)

```ts
class MermaidError extends Error {
  code: 'SYNTAX' | 'SEMANTIC' | 'UNSUPPORTED_DIAGRAM' | 'UNSUPPORTED_FORMAT' | 'NOT_LOADED' | 'LIMIT' | 'INTERNAL';
  message: string;                                                // multi-line formatted code frame (or full error text)
  readonly shortMessage: string;                                  // single-line summary: diagnostics[0].message or first line of message (D947)
  line: number; column: number; offset: number; length: number;   // original source, 1-based line/col (EOF clamped, D947)
  expected?: string[]; diagnostics: Diagnostic[];                 // all diagnostics, first is primary
  limit?: 'maxSourceLength' | 'maxEdges' | 'maxNodes' | 'maxDepth' | 'maxOutputLength' | 'maxLayoutWork'; // code LIMIT
}
```

`NotLoadedError` (`code: 'NOT_LOADED'`, `missing: Resource[]`) and `UnsupportedFormatError` (`code: 'UNSUPPORTED_FORMAT'`) are subclasses.

**Messages (R-ERR-2, R-ERR-5, D50, D947).** Messages are written for authors, not parser developers:

- They name the construct in Mermaid terms ("Unclosed node label: the `[` has no closing `]`."), never a token kind or grammar rule and never a diagram-relative line number (D947). The `Expected` table (§4.2) maps every token kind to a human name, and tests fail if a message contains a raw token/rule name or an embedded line number. Secondary locations (such as an earlier duplicate declaration or where an unclosed construct ends) are carried in `Diagnostic.related` instead.
- They add a fix hint where the cause is clear ("Add `end` after the last statement.").
- `MermaidError.message` keeps the multi-line formatted code frame (snippet with a caret, at most 5 grouped expectations, and related notes; D85, D947), while `MermaidError.shortMessage` always returns a single-line summary (`diagnostics[0].message` when diagnostics exist, otherwise the first line of `message`; D947).
- Zero-width EOF ranges (`src.length..src.length`) on diagnostics and `related` notes are clamped at diagnostic boundaries to the end of the last non-whitespace content line (or `0..0` for empty/whitespace-only input) so trailing newlines never land past the diagram or onto a closing Markdown fence, while `LineIndex` and completion probing (`probe: offset`) stay exact (D947).
- Non-fatal warnings returned in `parse()`, `render()` and `renderSync()` `warnings` preserve optional UTF-16 `range` and `related` fields from preprocessing and parsing (defensively copied and shifted for embedded `mermaid id { ... }` blocks; D947).
- The error corpus in `packages/conformance/src/<type>/__snapshots__/<type>-errors.md` is snapshotted with v12's message next to v13's, and reviewed; the bar is "clearly better than v12".

**Error image (R-ERR-3, D49).** Behaviour matches v12. `render()` rejects with `MermaidError`, and unless `suppressErrorRendering` is set, the DOM adapter puts an error image where the diagram would be. `run()` catches per diagram and carries on with the rest. The error image is an SVG built by core's `renderErrorSvg(error, ctx)` through the same `SvgWriter`, so it is themed and inside the allow-list; the message is escaped text.

## 12. Plugins and how they load (R-PLUG-*, D35, D40, D41, D162–D169, D585–D590)

There are two kinds of plugin, both pure: **diagram** plugins (one diagram type each) and **extension** plugins (hooks that apply to any type) (R-PLUG-2, D52).

**Registration and kinds (D920).** An app registers plugins of every kind with `registerPlugins`: diagrams (given, as a `LazyDiagram` or by manifest), extensions (given or by manifest) and layouts (`LayoutLoader`s, a layout package's `LayoutLoader[]` as one item, or a `layout` manifest). Each plugin may carry its kind: `kind: 'diagram'`, `'extension'` or `'layout'`, the words a manifest's `plugin` field uses. `@mermaid-js/core` exports `defineDiagram` (for a `DiagramPlugin` or a lazy descriptor) and `defineExtension`, which return the plugin tagged; a layout loader is tagged by hand, and the first-party plugin and layout packages tag theirs. A tagged plugin is checked as its kind, and an unknown kind throws `TypeError`. An untagged plugin is classified by its members, strictly: a `name` and a `loader` without an `id` is a layout, and any of `detector`, `loader`, `parse`, `render` or `layoutKind` makes a diagram, which `checkDiagram` then holds to the diagram contract, so a diagram missing its detector throws instead of becoming an extension that never runs. Anything else is an extension. `lazyLoad` and `replace` apply to diagrams. v12's `registerExternalDiagrams` takes diagrams only: an extension or a layout, given or by manifest, throws `TypeError` naming `registerPlugins` before anything in the call is registered. `registerLayoutLoaders` stays as v12 had it. The CDN queue and `@mermaid-js/plugin-autoload` register through the same classification.

### 12.1 Diagram plugins

```ts
interface DiagramPlugin<M = unknown, L = LayoutModel> {
  id: string;                                   // 'flowchart'
  aliases?: string[];                           // 'graph', 'flowchart-v2', 'flowchart-elk'
  detector: (text: string, config: ResolvedConfig) => boolean;
  formats: ('svg' | 'ascii')[];                 // R-ASCII-5; also in the manifest
  layoutKind: 'graph' | 'custom';               // 'graph' requires L = LayoutModel (§6.1)
  layoutEngine?: { default: string; aliases?: Record<string, string> };   // M4 (D284): mindmap { default: 'tree', aliases: { 'cose-bilkent': 'tree', 'tidy-tree': 'tree' } }
  parse(text: string, ctx: RenderContext): ParseResult<M>;
  resources?(ast: AstNode, ctx: RenderContext): Resource[];   // icon packs, math, layout engine (R-API-2)
  labels?(model: M): readonly string[];         // label texts as written, so an extension scans only labels for its delimiter (D176, D178)
  icons?(model: M): readonly DiagramIcon[];     // M4 (D293): icon names drawn outside labels, as written (flowchart icon shapes, mindmap ::icon()); DiagramIcon = string | { name, fallbackPrefix? }
  layout?(model: M, ctx: RenderContext): L;     // graph: may use ctx.layout(graph); custom: own algorithm
  render(model: M, layout: L, ctx: RenderContext, w: SvgWriter): void;
  ascii?(model: M, layout: L, ctx: RenderContext): string;   // M2: lazily loaded entry, draws with core/ascii (§6.3)
  configSection?: string;                       // M5a (#497): its config section when not `id` (wardley's v12 `wardley-beta`, D421); the manifest's `section` says the same for the language service
  configDefaults?: object;                      // its schema section defaults
  theme?: DiagramThemeTable;                    // M5a (D331): its own theme variables, rules and family entries (§8.1)
}
// e.g. DiagramPlugin<SankeyModel, SankeyLayout>: columns, node bands, link ribbons
```

**Layout engine (M4, D282, D284, D285).** `layoutEngine` is a graph plugin's own engine. (D284 called it `layout`, which is the layout method above.) `mermaid` puts `default` into the plugin-defaults config layer as `layout`, above core's defaults and below `initialize`, front matter and directives, so it applies when no config layer sets `layout`. `aliases` map `layout` names to engines before lookup (mindmap: v12's `cose-bilkent` and `tidy-tree` to `tree`, silently). A name the user sets is honoured: `layered`, `dagre` (still `layered`, D173), or a registered engine such as `elk.*`. An unknown name draws with `default` and adds `LAYOUT_UNKNOWN`; an ELK name without the ELK plugin draws with it and adds `ELK_NOT_INSTALLED`; both name the engine that draws. `tree` is a first-party lazy loader in `mermaid`'s engine registry: `prepare()` loads it (also when it stands in for an unknown name), `renderSync` without it throws `NotLoadedError` (`{ kind: 'layout', name: 'tree' }`), and a layout manifest may not claim it. Only a plugin whose `default` it is reaches it (D285): for every other diagram `layout: tree` is unknown, unless the integrator registers a `tree` loader, which replaces the first-party one for every diagram. `compass` is a first-party lazy loader too, loaded by `prepare()` the same way, but any graph type reaches it by name (D502, D327); it is exempt from that gate, as `swimlane` is (D535), which draws lanes only for a plugin with a `swimlane` lane part and otherwise warns `SWIMLANE_LANES_NOT_DRAWN` (D862). Architecture has no aliases: `layered` and `dagre` lay it out, and its layout adds one `ARCHITECTURE_PLACEMENT_IGNORED` warning naming what they ignore (the sides' placement, `{group}` ends, `align`) (D560). The same holds for every engine that draws it and reads no side, a layout plugin's included (D792): `mermaid` tells a diagram whether the name found a layout, built in or registered (`RenderContext.layoutFound`; false for an unknown name or a plugin that is not registered, where the diagram's default draws), so the diagram does not decide by the name alone.

**Theme table (M5a, D331).** `theme` is plain data (`DiagramThemeTable`, `@mermaid-js/core/theme`): `section?` (D335), `vars` (name → `{ alias, kind, nested? }`, any kind), `rules: { light, dark? }` and `families?`, each family's `{ rules?, values?, tokens?, dark?, fallback? }`. Precedence is §8.1's. A var whose name core defines is ignored, and a fragment rule with a table var's name loses to the table (D337). First-party tables come from the package's `src/theme/vocabulary.ts` through `gen:theme` (§8.3); the recipe is `v13/docs/agents/port-diagram/theming.md`. **Direction (D331):** core and the theme specs never name a variable of any package's table, a diagram never names a theme (a `fallback` names a family), and a table's rules read only core's shared vocabulary, palette slots and its own vars, and write only its own. `tools/gen-config/src/theme-direction.spec.ts` checks these over each runtime import graph's string literals, with the plugin's `theme.vars` equal to its vocabulary, and has a planted negative case for each rule; `cdn-build.spec.ts` checks core's built closure (§8.3).

**Manifest** in the plugin's `package.json`:

```json
"mermaid": { "plugin": "diagram", "id": "gantt", "formats": ["svg"], "detector": "./dist/detector.js", "entry": "./dist/index.js" }
"mermaid": { "plugin": "diagram", "id": "flowchart", "formats": ["svg", "ascii"], "detector": "…", "entry": "…", "ascii": "./dist/ascii.js" }
"mermaid": { "plugin": "extension", "id": "interactions", "entry": "./dist/index.js" }
"mermaid": { "plugin": "layout", "names": ["elk", "elk.stress"], "entry": "./dist/index.js", "config": "./dist/config.js" }
```

`plugin` is the kind. Extension manifests have no detector; the entry is loaded when the plugin is registered (`registerPlugins`, autoload or the CDN queue, §12.4). `mermaid` does not read manifests from disk: they are for `@mermaid-js/plugin-autoload` and the language server (D586).

**Main export: a lazy descriptor (D586, #867).** A diagram plugin package's main export is a `LazyDiagram`, so an app registers it in code with no bundler plugin: `import box from 'mermaid-box'; registerPlugins([box])`. The package keeps three modules: `detector.js` (a small, import-free function), `entry.js` (the full `DiagramPlugin`, exported as default and by name) and `index.js`:

```js
import { detector } from './detector.js';
export default { id: 'box', detector, formats: ['svg'], loader: () => import('./entry.js') };
```

`index.js` imports only the detector, so a bundler puts it in the page's scripts and puts `entry.js` in its own chunk, loaded on the first render of the type. `loader` may resolve to the plugin itself or to a module whose `default` (or `diagram`) export is the plugin, so `() => import('./entry.js')` works as written. The manifest's `detector` and `entry` point at the two modules (not at `index.js`), and `exports` lists `.`, `./detector` and `./entry`; the language server and autoload read the manifest. Extension plugins keep exporting their extension object. The e2e fixture `mermaid-fixture-diagram` has this layout, and `e2e/platform/explicit-registration.spec.ts` builds it on four bundlers without a bundler plugin.

**Layout manifests (M3.5, D177).** `names` is required and non-empty, and never claims the built-in `layered` or `dagre` (D127, D171), or `tree` (D284); `entry` is required, and `id`, `export`, `config` and `supports` (D784) are optional; a layout has no `detector`, `formats` or `ascii`. Activation registers each name lazily, as `registerLayoutLoaders` does. The entry loads once, when a diagram first names one of the layouts. Its export (`export`, else the default export) is either v12's `LayoutLoader[]`, looked up by name, or one engine that serves every name. `config` names a small module whose `config` (else default) export is the package's config fragment. It is loaded eagerly with the manifest, like a detector, so the keys are known before the entry loads. The same module may export `extension`, the package's `ExtensionPlugin` (M3.5, #243): it runs as `LayoutLoader.extension` does, only on renders laid out by one of the package's names. Through `registerPlugins` the caller passes them as `ManifestPlugin.config` and `ManifestPlugin.extension`; a manifest with `config` but no fragment is refused, and so is an extension with no `config` module.

**`supports` is an offer (D784, #1515).** `supports` lists what a layout honours beyond the plain graph; `pin` is the one value so far. It is an offer, not a requirement, so a value this Mermaid does not know is ignored: a layout package built for a later Mermaid that declares `["pin", "ports"]` still loads, and is read as `["pin"]`. In a manifest it must be an array of strings (anything else is an invalid manifest); known values are kept, unknown ones are dropped, and duplicates and an empty list are fine. A `LayoutLoader.supports` given to `registerLayoutLoaders` is read the same way where it is used: an unknown value is not asked for, and a `supports` that is no list offers nothing. `formats` differs on purpose: an unknown format is something the plugin needs from the host, and stays an error.

**Layout loaders (R-LAYOUT-2, M3.5).** `registerLayoutLoaders` takes v12's `{ name, loader }[]`; the loader resolves to a `LayoutEngine` (or a module with `layout`/`default`). D784 adds an optional `supports?: readonly 'pin'[]`, what the engine honours beyond the plain graph (§6.1, pins). M3.5 adds two optional fields, shared by every loader of one package: `config`, its config fragment (below), known from registration on; and `extension`, an `ExtensionPlugin` that runs only on renders laid out by one of that package's names, through a per-render runner of the registered extensions plus it, so every other render keeps the stream writer. `@mermaid-js/layout-elk`'s default export is such a `LayoutLoader[]` (nine names, one `elk` fragment, one extension for its warnings, §6.1). It is registered in code, or by `@mermaid-js/plugin-autoload` from its manifest (D589, D590): `{ "plugin": "layout", "names": [the nine], "entry": "./dist/index.js", "config": "./dist/plugin.js" }`, and `plugin.js` (as small as the entry) exports the fragment as `config` and the entry's own extension object as `extension`, so the hooks see the engine the entry loads.

**Config fragments (M3.5, D153).** A plugin can declare a `ConfigFragment` (`@mermaid-js/core/config`): `{ id, keys, defaults?, aliases?, secure?, themeVariables? }`. `keys` is a key tree like core's generated one. `defaults` merge over core's defaults and below everything else. Each alias `{ from, to, when?, value? }` moves a legacy key (for example `look: handDrawn`) to the plugin's key in each config source, before the schema check. A source that also sets `to` keeps its own value. `secure` lists top-level keys of the fragment that only the integrator sets: diagram text (front matter, a directive) that names one gets `CONFIG_SECURE_KEY` and is ignored, as for core's integrator-only keys (D833). `themeVariables` are new theme variables with a default rule or value, colour-only and global (D336); reusing a name core already has is refused. So are top-level keys core's schema has, defaults outside the fragment's own keys, and aliases from or to a secure or integrator-only key. An extension carries its fragment as `ExtensionPlugin.config`, a layout as `LayoutLoader.config` or the manifest's `config` module. The fragment counts from registration on, one per `id`. Its keys validate only while the plugin is registered, and are unknown keys otherwise. Core never names a plugin. A package keeps its fragment as `schema/config.fragment.yaml`, an annotated schema with an `x-mermaid-fragment: { id, aliases?, secure?, themeVariables? }` header. `pnpm gen:config` turns it into `src/generated/config-fragment.ts` (`configFragment`) and documents the keys in a "plugin" section of the config reference. A fragment may not reuse a key core's schema has.

**Formats (R-ASCII-5, D58).** `supportsFormat(type, format)` reads `formats` from the manifest, so hosts can check without loading the package. A type supports ASCII through an `ascii` hook, or by being graph-based on the shared layout. Asking for an unsupported format throws `UnsupportedFormatError`, never an approximation. The docs' type × format matrix is generated from the manifests.

### 12.2 Extension plugins and hooks

```ts
type LaidOut =
  | { kind: 'graph'; diagram: string; layout: LayoutModel; units: 'px' | 'cell' }   // units: M2 (D86)
  | { kind: 'custom'; diagram: string; layout: unknown; units: 'px' | 'cell' };

interface ExtensionPlugin {
  id: string;
  postParse?(ast: AstNode, ctx: RenderContext): AstNode;
  postLayout?(l: LaidOut, ctx: RenderContext): LaidOut;      // must return the same kind
  postRender?(tree: SvgTree, ctx: RenderContext): void;        // edits in place, before serialisation (§7.1)
  afterMount?(el: Element, result: RenderResult, state, mount?: MountContext): void; // DOM adapter only
  claims?: ('callbacks')[];                                    // features it handles, to silence core's warning
  inline?: InlineProvider[];                                   // M3.5 (D177): boxes for delimited label spans (§5.3); M4: or pattern matches (D293)
  label?: { box(raw: string, req: LabelRequest, ctx: HookContext): InlineBox | undefined };   // D695: a whole label as one box (§5.3); req is the inline req plus { maxWidth, markup, role?, minWidth? } (D699, D930)
  glyphs?: { glyph(name: string, req: { size, fallbackPrefix?, paint?, warn, iconPacks, scratch }): SvgFragment | 'pending' | null | undefined };  // M4 (D293): icons outside labels, fitted into the size square, as ctx.icon; null = unresolved (the extension warns), 'pending' = a placeholder (D299), undefined = none (declined)
  resources?: {                                                // M3.5 (D178): what it loads lazily (R-API-2)
    provides: Resource[];                                      // preload({ math: true }) loads those of kind 'math'; name: '*' declares a dynamic kind (D858)
    missing(parse: ParseResult, req: { config, format, diagram?, source?, deterministic?, iconPacks, labels?, icons? }): Resource[];   // sync; prepare loads them, renderSync throws; labels(), icons(): DiagramPlugin.labels, .icons
    load(r: Resource): Promise<void>;
  };
  config?: ConfigFragment;                                     // M3.5 (D153): its own config keys (§12.1)
}
interface LazyExtension {                                      // D911: loads an ExtensionPlugin body on first use
  id: string;
  config?: ConfigFragment;                                     // registered eagerly and kept after load (allows default/secure overrides)
  claims?: ExtensionClaim[];                                   // registered eagerly at parse time
  needs(parse: ParseResult, req: ResourceRequest): boolean;    // pure sync predicate: when true, prepare() loads body and hooks activate
  load(): Promise<ExtensionPlugin | { default: ExtensionPlugin } | { extension: ExtensionPlugin }>;
}
type InlineProvider =
  | { open: string; close: string; box(source, req): InlineBox | undefined }   // '$$', '$$': source is the text between
  | { pattern: RegExp; box(source, req): InlineBox | undefined };             // M4 (D293): source is the whole match
// req: { font, measurer, metrics, ex, warn, iconPacks, scratch }; box is sync; undefined = as written
type InlineBox = { width: number; height: number; baseline: number; node: SvgFragment };     // px
// RenderContext.icon?(name: string, size: number, options?: { fallbackPrefix?: string, paint?: OutlinePaint }): SvgFragment | null | undefined
//   with options.pending: true, also 'pending' for a placeholder (IconLookup)
```

- Hooks run in registration order. Each gets the frozen context, so they can't change config.
- `postLayout` hooks that only understand graphs act on `kind: 'graph'` and pass other layouts through unchanged. A hook written for one diagram type checks `diagram`. The runner rejects a hook result whose `kind` differs from its input.
- `postRender` runs on the compact tree; core then re-checks the allow-list, so a hook can't introduce `<script>`, `on*` or unsafe URLs (R-SEC-2).
- `afterMount` exists only in `mermaid`'s DOM adapter (`run`, `mount`, `bindFunctions`). Core never calls DOM code. Its optional last argument, `MountContext` (D833), is `{ source, rerender(text) }`: the diagram text as drawn and a way to draw other text into the same element (`mount()` through its `update`, so its queue applies; `run()` into the element, binding the new drawing with the new text). `RenderResult.bindFunctions(el, mount?)` takes it too. A diagram embedded in another's block gets none.
- A layout loader's extension (`LayoutLoader.extension`, D174, or a layout manifest's `config` module's `extension` export) runs only on SVG renders that layout draws. Which layout draws a render is known only once its config is resolved, after parse claims are read, and inline providers, glyphs and resources are gathered for every render, so registration refuses such an extension with `claims`, `inline`, `glyphs` or `resources` (`TypeError`): register those with `registerPlugins`. Its `config` fragment joins with the layout's.
- Inline providers (D177) are registered with the extension, synchronously, and run during label layout, so `box` is synchronous. An engine that loads lazily (math, D178) is a resource its extension asks `prepare()` for; until it has loaded the provider returns `undefined`. Of every provider's next span the one that starts first wins; on a tie, the first registered. A pair's span is its `open`, the fewest characters, then `close`; a pattern's is a non-empty match (an empty match moves the search on by a code point). The runner checks each provider (a `RegExp` `pattern`, or non-empty `open` and `close` strings, and `box()`) and each box (finite sizes, a fragment node), and reports a throwing provider as `MermaidError('INTERNAL')` naming the extension, as for hooks. A feature core knows (`$$…$$`, D296's `fa:fa-…`) warns its not-rendered code once per render for a span no provider's span covers in the label (a provider that takes a span and declines it warns itself). The render's warnings reach providers (`InlineRequest.warn`, `GlyphRequest.warn`) through one deduper: a feature's not-rendered code (`ICON_NOT_RENDERED`, D291) once per render, any other code and message once per render. `InlineRequest.standIns` lists what the render is drawn without (the resources its `PLACEHOLDER` warning names, D655): a provider whose engine is among them declines without a warning of its own.
- A whole-label provider (D695) is asked through the render's inline spans, which the hook run hands its providers at the start of the render. It gets the hook context, as an outline drawer does (D655), so it reads the config and shares `state` with its `afterMount` hook with no `postParse` hook (which would force the full parse) and no module state. `RenderContext.deterministic` tells a provider that measures with the DOM to decline. A failing provider is reported as its extension's (`failed in label`), and its box is checked against the allow-list like an inline box. A box hides the label from inline providers, so a provider that cannot draw a label's math or icons declines that label (D697). How to write an extension, and what each part costs, is in [extension-plugins.md](extension-plugins.md).
- Glyphs (D293) draw icons a diagram places outside labels: flowchart icon shapes, mindmap `::icon()`, and M5's architecture, treeView and usecase. Core exposes them as `RenderContext.icon?(name, size, { fallbackPrefix, paint })`, which asks each extension's `glyphs.glyph(name, { size, fallbackPrefix, paint, warn, iconPacks })` in registration order and takes the first glyph it gets; with none, `null` if an extension returned `null` (the name does not resolve, and that extension warns `ICON_NOT_RENDERED`), else `undefined` (a placeholder, or no extension has it). A provider returns `'pending'` for a placeholder (a glyph whose data is still loading, D299); a caller that passes `pending: true` gets `'pending'` back for one, so its `undefined` means only that no extension has the name, which no extension warned about (flowchart's icon shapes then say `ICON_NOT_RENDERED` themselves). Without the option, a placeholder stays `undefined`. Flowchart gives its deprecated alias `ICON_UNAVAILABLE` (D299) for every icon shape glyph it does not draw, but not for a placeholder. The provider fits the glyph into the `size` square at the origin, centred and scaled as `xMidYMid meet`, exactly (no rounding: a 2048-unit pack in 64 px scales by 0.03125); the runner checks it is an allow-listed fragment and returns it as given. The diagram places the square and gives the colour as `paint` (`GlyphOptions`, D298), which the provider applies: a colour as the glyph's `color`, the render's gradient (`url(#…)`) in place of each `currentColor` fill and stroke. `ctx.icon` is absent when no extension has `glyphs`, and in text output, so without one every output is byte-identical. `warn` gives each warning once per render, and `scratch` is one object per render, the same in every `InlineRequest` and `GlyphRequest` and in hooks as `ctx.inline.scratch`: what providers note for a `postRender` hook goes there (keyed by extension id), so an extension keeps no module state; a throwing or malformed glyph is `MermaidError('INTERNAL')` naming the extension. The extension finds which packs a diagram needs from `ResourceRequest.labels()` and `ResourceRequest.icons()` (`DiagramPlugin.icons`, the names drawn outside labels).
- As built in M1: hooks get `HookContext` = the frozen `RenderContext` plus `diagram` (the plugin id) and `state`, the extension's own scratch object for that render, which `afterMount(el, result, state)` also gets (how `postParse` hands click callbacks to `afterMount`). Core's `HookRunner` runs the hooks; `RenderResult.bindFunctions` is set when an extension has `afterMount` and is the adapter's entry point. A failing hook, a changed `kind` or an allow-list failure after `postRender` rejects with `MermaidError('INTERNAL')` naming the extension.
- Icon packs (D294) live on the `mermaid` API object (`registerIconPacks`), one registry per `createMermaid()`, as layout loaders do. An extension reads them as `IconPacks` (`names()`, `state(name)`: `ready`, `pending` or `failed`, `get(name)`, the pack as registered or loaded with `prefix` set to the registered name, unchecked, and `error(name)`, the last failed load's message) from `ResourceRequest.iconPacks` (which adds `load(name)`, and has no `register`), and from `RenderContext.iconPacks`, `InlineRequest.iconPacks` and `GlyphRequest.iconPacks`, a view without `load`, so a draw cannot start a loader (R-ARCH-6); it keeps no state and packs registered before it still count. `iconPack` resources are the API object's: `missing()` reports each pack a diagram names that is not `ready` as `{ kind: 'iconPack', name }` without providing it; `prepare()` runs that pack's loader (nothing for an unregistered pack), and `renderSync` throws `NotLoadedError` naming a `pending` one (or warns `PLACEHOLDER`). An unregistered pack is unresolved, not missing (D291): the render goes on. A loader that rejects leaves the pack `failed`: `prepare()` still resolves, `renderSync` does not throw for it, and the next `prepare()` runs the loader again (D299). `mermaid` does not warn about a failed pack: the extension does, naming it (D299). Registering a name while its loader runs loads the new pack in its place, so `prepare()` never leaves it `pending`. An extension that draws icons claims `icons`; while none does, renders with registered packs warn `ICON_PACKS_UNSUPPORTED`.
- Lazy extension loaders (`LazyExtension`, D911) are registered through `registerPlugins` and cached per `Registry` instance (zero module state). A loader registers its `config` fragment and `claims` eagerly and stays dormant until a render where `needs(parse, req)` returns `true`, or until `preload({ extensions: [id] })` loads it. `prepare()` loads any needed unloaded extension and then runs that extension's own `resources` (such as `plugin-html-labels`'s D858 image preloading or `plugin-icons`'s D294 icon packs) in the same call; `renderSync()` before loading throws `NotLoadedError` with `{ kind: 'extension', name: id }` (or warns `PLACEHOLDER` with `placeholders: true` for SVG output; ASCII output still throws `NotLoadedError`). Once loaded, a lazy extension's hooks (`postParse`, `postLayout`, `postRender`, `afterMount`, `inline`, `label`, `glyphs`, `outline`) run only on renders where `needs()` returns `true`, so plain diagrams keep the lean parse (`dataAst`), streaming `SvgWriter`, and zero `bindFunctions`. `@mermaid-js/plugin-hand-drawn/loader`, `@mermaid-js/plugin-html-labels/loader`, `@mermaid-js/plugin-icons/loader` and `@mermaid-js/plugin-interactions/loader` ship these descriptors while keeping their eager root exports unchanged.

### 12.3 Interactions plugin (R-PLUG-9, D47)

`@mermaid-js/plugin-interactions` restores v12 `click X callback` / `call` from M1. Core keeps callbacks in the model and emits `data-id`/`data-ast` on every node. The plugin:

- reads the callbacks from the parse result through `postParse` (and claims `callbacks`, so core doesn't warn);
- binds click handlers in `afterMount`, resolving function names the way v12 did. This includes looking names up on `window`, which is why it runs only when the integrator registers it (D590) and diagram text can't enable it, and why callbacks are bound only under `securityLevel: 'loose'`, as in v12 (D554, #697). Under any other level the plugin collects no callback and warns `CALLBACK_IGNORED` once per render;
- provides `RenderResult.bindFunctions`, so v12 call sites that call `bindFunctions(el)` after `render()` keep working.

Its config keys (moved from the core schema) live in its own schema section.

As built in M1: hooks see the AST, not the model, so the AST node of a `click … callback` / `call` statement carries `callback: AstCallback` (`{ targets, name, args? }`, from `@mermaid-js/core/parser-kit`); the plugin collects every such node in `postParse` into its `state` and binds `g.node[data-id]` elements in `afterMount`, once per element. v12 had no click-callback config keys (`securityLevel: loose` gated them), so the plugin has no schema section. Since D554 (#697) callbacks again need `securityLevel: 'loose'`. Since D854 `loose` is a resolved level of its own, so the plugin reads `ctx.securityLevel === 'loose'`, and sequence actor menus follow the same gate (`MENU_IGNORED` outside `loose`).

### 12.4 Loading plugins

Plugins are registered in code (D585). `mermaid` discovers nothing: it reads no `node_modules`, has no Node entry and no build plugin, and installing a package enables nothing (D590). Until a plugin is registered, its diagrams give `UNSUPPORTED_DIAGRAM`, whose message names the ways to register it (`registerPlugins`, and in Node also `@mermaid-js/plugin-autoload`), and its extension does not run. That holds for the optional first-party packages too (`plugin-interactions`, `layout-elk`, `plugin-math`, `plugin-icons`). Diagram text can never enable a plugin. The reasons are in [ADR-6](adr/0006-plugin-discovery.md).

**Loading paths:**

| Path | Mechanism |
| --- | --- |
| First-party, any env | `mermaid` depends on all `@mermaid-js/diagram-*`. A generated `registry.gen.ts` holds `{ id, detector (static import, tiny), load: () => import('@mermaid-js/diagram-x') }`. Bundlers code-split per type (R-PLUG-4). |
| In code, any env | `registerPlugins()` (R-PLUG-6) and `registerLayoutLoaders()`: `import box from 'mermaid-box'; await mermaid.registerPlugins([box])`. A diagram package's main export is a lazy descriptor (D586, §12.1), so every bundler puts the detector in the app's scripts and the entry in its own chunk, with no build plugin; extensions are registered the same way. `e2e/platform/explicit-registration.spec.ts` builds this on Vite, webpack, Rollup and esbuild, and with npm. |
| Node, on request | `@mermaid-js/plugin-autoload` (D589), Node only. It scans when the app calls `await autoload(mermaid, { root? })` and registers what it finds, in package-name order, one `registerPlugins` call per package. The root is the nearest directory at or above `process.cwd()` whose `package.json` has a `name` or a dependency field (type-marker files such as `dist/package.json` are walked past). Only the packages the root `package.json` declares are read (the keys of its `dependencies`, `devDependencies`, `optionalDependencies` and `peerDependencies`, D589), each at `<root>/node_modules/<key>`; `node_modules` is never listed and ancestor folders are never read. An npm alias is found under its key and reported under the name in its own `package.json`; a declared package that is not installed is skipped silently, and a package hoisted there without being declared is not found. Every manifest path must resolve inside its package, through symlinks too (D157's confinement), and each discovery-time import (detectors, extension entries) has a 5 s limit. A package that fails is skipped with a `PLUGIN_SKIPPED` warning that `autoload` returns, never a thrown error. A root without `node_modules` (a server deployed as a bundle) or without a readable `package.json` gives a warning meant for a log, never one on renders. The scan only reads files; `scanPlugins` is exported for tools, and the language server uses it behind its own opt-in (`plugins: true`, D157, D577, D579). The `mermaid` CLI registers one package with `--plugin <package>` (repeatable) and runs autoload with `--autoload`, importing the package from the project at run time so the bin keeps no dependency (R-PERF-2). |
| CDN (`mermaid`) | Five files in `dist/` (D912 amending D162; D163, D913, D915): `mermaid.esm.min.mjs` and `mermaid.esm.mjs` (recommended lazy ESM with chunks under `chunks/` and `chunks/esm/`), `mermaid.min.js` and `mermaid.js` (self-contained single-file classic IIFE bundles with all 34 first-party diagrams and third-party licence notices inline, no lazy chunks, for backwards compatibility, `file://` pages and non-ESM hosts), and `mermaid.core.mjs` (thin ESM re-export of `./index.js` for bundlers). The old `cdn-loader.ts` stub and `data-cdn-base` attribute are deleted (D912). Lazy ESM chunks load from the directory of the ESM entry (`initialize({ cdnBase })` is disabled and no longer moves them, D945 replacing D163; never loaded from diagram text, R-PLUG-7). `startOnLoad` defaults to `true` in all CDN builds and `false` in npm entries (D913); no source maps are emitted (D915). Third-party scripts push themselves onto `globalThis.mermaidPlugins`, before or after `mermaid` (D167), in both ESM and classic IIFE builds: `mermaid` drains the queue at startup and replaces `push`, and each entry registers on its own (anything `registerPlugins` takes, a layout package's `LayoutLoader[]` included, item by item, so a warning names a loader by its layout name unless the page pushes `{ ...loader, package }` items; with its npm `package` name, which names it in warnings; without one the manifest id, then the plugin id stands in, with a console warning; or a seam entry, which has a `plugin` or a `names` list). Every API object of the build, `createMermaid()` ones too, takes every entry, earlier ones included. A second copy of the build on one page finds the queue connected, warns once, and leaves the queue, `globalThis.mermaid` and the `startOnLoad` render to the first. |
| CDN (`@mermaid-js/mermaid-max`) | Self-contained lazy ESM folder (`dist/mermaid-max.esm.min.mjs`, `dist/mermaid-max.esm.mjs`, and `dist/chunks/`) holding core, all 34 first-party diagrams, and lazy chunks for all eight browser-compatible plugins and layout engines (`plugin-hand-drawn`, `plugin-html-labels`, `plugin-icons`, `plugin-interactions`, `plugin-math`, `layout-elk`, `layout-tidy-tree`, `layout-grid`) with third-party licence notices and no source maps (D910, D911, D912, D913, D915). Works when copied to another host; `startOnLoad` defaults to `true`; no single-file classic IIFE build (D912). |

**The CDN queue's seam.** The queue hands its entries to one internal seam (`addDiscovered` in `mermaid/src/discovery.ts`; the name is from the time `mermaid` discovered plugins): a list of `{ kind: 'plugin', package, plugin }` or `{ kind: 'layout', package, names, loader }`. Queued diagrams stay lazy (detector now, entry on first detection, with no time limit); queued extensions load when they are queued. A queued layout registers its names lazily (`elk`/`elk.*` take over the built-in aliases; `layered` and `dagre` stay first-party). The skips go into the next draw that succeeds as `PLUGIN_SKIPPED` warnings. Draws wait for a queued entry still loading at most 5 s, then render without it with a `PLUGIN_SKIPPED` warning that names the package; a late registration still lands for later draws. The extension entries of one hand-over load in parallel.

**`cdnBase` is disabled (D945).** There is no `cdnBase` key: in `initialize()`, front matter and `%%{init}%%` it is unknown like any other, and changes nothing. There is no `discovery` key: it is unknown like any other. `renderSync`, `detectType` and `supportsFormat` do not wait for a CDN-queue registration still in flight: `await preload()` first.

**Detector order (D166, D588, [ADR-6](adr/0006-plugin-discovery.md)):**

1. First-party detectors, in v12's registration order (detection order is part of "syntax is sacred").
2. The CDN queue's third-party detectors, in the order the page queued them: the position of the `push`, whichever script finishes loading first. A script tag's order is what the page wrote, as a registration's is (D588).
3. Registered detectors, in the order the app registered them (D588). Autoload registers through the same call, so its plugins are here, in package-name order.

A queued plugin whose id or type is first-party is skipped with a warning; taking over a first-party type needs `registerPlugins(…, { replace: true })`, whose detector then runs in that type's first-party slot. When two queued packages claim one diagram id, extension id or layout name, the one queued first wins and the other is skipped. A registration in code beats the queue without `replace`, silently, for every kind; a queued extension whose id is already registered in code is not loaded. Extension hooks follow the same order.

**Layout packages (M3.5, D177).** A layout package is registered with `registerLayoutLoaders`; autoload and the CDN queue take `layout` manifests too. Each name is registered as one lazy loader, with the package's config fragment (and its `extension`, if the module exports one) loaded eagerly from the manifest's `config` module. The seam's `layout` arm carries both as `config?` and `extension?`, and what its layouts honour as `supports?` (D784). A `registerLayoutLoaders` call wins over the queue, extension included: the registered loader's own extension, or none, replaces the queued one for that name. A registered or queued `elk`/`elk.*` takes over the built-in aliases.

## 13. Testing architecture (R-TEST-*)

### 13.1 Parity oracle (`packages/conformance`)

```
corpus source ──► mermaid@12 (jsdom-free: parser + db only, via its diagram API) ──► normalise ──┐
            └───► v13 plugin.parse ──────────────────────────────────────────────────────────────────────────────► normalise ──┴─► deep-equal | divergences.json
```

- **Reference pattern:** the Chevrotain branch (`flow.parse-corpus.spec.ts` with `PARSE_FIXTURE_PATH`, `flow.db-parity.spec.ts` snapshot functions). The normaliser for flowchart is literally its `snapshotVertex` / `snapshotEdge` shape.
- **Tiers:**
  - PR CI: in-repo corpus (e2e `.mmd`, docs examples, ported spec strings, the 158-diagram bench corpus).
  - Nightly CI: fuzzing with a seeded mutator (from the reference implementation's `tests/support/corpus.ts` approach).
  - QA, not CI: the external 10k+ set via `PARSE_FIXTURE_PATH`, run by quality assurance with the same runner (R-TEST-1, O-3). Where QA reads the set from is still open.
- **`divergences/<type>.json`** (one file per type, read as one list): `{ id, inputHash, kind: 'accept'|'reject'|'model', reason, owner, since }`. Unlisted divergences fail; listed ones that disappear fail too, so the list stays honest (R-COMPAT-4).
- **Oracle bump job:** a weekly workflow bumps `mermaid@12` and opens an issue per new failure cluster (R-COMPAT-8).

### 13.2 Render properties (vitest, every corpus input)

These run with `deterministic: true` and the table measurer:

- well-formed XML;
- the allow-list check (`assertInert`, tags/attrs/style props/URLs);
- determinism, by rendering twice;
- no `NaN`, `Infinity` or `undefined`;
- the bounding box contains all elements.

### 13.3 Visual

A Playwright/Argos baseline on a curated subset: per shape, per edge type, per theme, subgraph cases, and wrapping and CJK. It reuses the `e2e/` helpers and the `.mmd` auto-discovery (`mmd-snapshots.spec.ts`). The gallery page is built from the same fixtures (R-TEST-6).

### 13.4 Tooling tests

- **Recovery set:** multi-error documents, with an expected diagnostic list.
- **Symbols:** expected definitions and references derived from the oracle model, by node id, for every corpus input.
- **Grammar differential (R-PARSE-9):** the generated reference parser and the hand-written parser agree on accept/reject and AST shape over the corpus plus generated sentences.
- **AST round-trip (R-PARSE-8):** for every corpus input, every vertex, edge and subgraph maps to exactly one `data-ast` element and back to its source range.
- **Writer backings:** streaming and tree-backed `SvgWriter` give byte-identical output over the corpus (§7.1).
- **Fixture plugins:** a fixture extension plugin exercises every hook; a fixture diagram plugin covers the manifest, the lazy descriptor and `supportsFormat`.

## 14. Performance plan (R-PERF-*)

**Size budgets (M3.5, D160, D161, D911).** Standard `mermaid`'s limits live in [`packages/mermaid/size-budget.json`](../../packages/mermaid/size-budget.json) and `@mermaid-js/mermaid-max`'s entry limit lives in [`packages/mermaid-max/size-budget.json`](../../packages/mermaid-max/size-budget.json) (both gzip level 9). Every check reads them from those files (`readSizeBudget` and `readMaxSizeBudget` in `packages/bench/src/size-budget.ts`); no spec or gate hard-codes a number. This document and REQUIREMENTS.md do not repeat the numbers either: the budget files are their only source, and each entry's `description` lists the decisions that set it.

**Setting a budget.** A raise needs the maintainer's approval and is set to the size CI measured: `actual` of gate `size` or `core-size` in the CI run's `bench-report/pr.json` artifact, or the `cdn-build.spec.ts` assertion for core / max. A local reading differs from CI by a few bytes either way, and the fetched size moves by about ±4 B between builds as chunk hashes change, so a budget set from a local reading fails in CI. When a size gate fails on a PR whose diff cannot change the bundle, the base is over: read the latest push run on `develop` before asking for bytes.

| Budget | What is measured | Limit (gz), in `size-budget.json` | Enforced by |
| --- | --- | --- | --- |
| `loaded`, R-PERF-1 (D160, amends D10) | Core + flowchart as a browser page loads them for one flowchart render: the bench runner renders a two-node flowchart after `initialize` and then reads the fetched resources (report `source: 'loaded'`; the static entry + flowchart-chunk closure is only a fallback) | `packages/mermaid/size-budget.json` `loaded.gzipBytes` | bench gate `size` |
| `core`, R-PERF-8 (D161) | Everything loaded before any diagram: the static import closure of `core.entry` (the CDN ESM entry `src/cdn.ts`, which is `src/index.ts` plus the queue and `cdnBase`), bundled with the bench's production esbuild options. No diagram, `ascii`, `language` or theme chunk | `packages/mermaid/size-budget.json` `core.gzipBytes` | `packages/bench/src/core-size.spec.ts` in `pnpm check` (no browser, ~1 s); the bench reports it too (gate `core-size`). `core-chunks.spec.ts` checks that one more lazy diagram adds only its registry row (D313) |
| `max` entry (D911) | Everything loaded before any diagram or plugin in `@mermaid-js/mermaid-max`: the static import closure of `entry.entry` (`packages/mermaid-max/src/cdn.ts`, holding core, the public API, registry, detectors, DOM adapter, and lazy loader wrappers for the 8 browser-compatible plugins and layouts — zero diagram chunks and zero plugin or layout engine bodies) | `packages/mermaid-max/size-budget.json` `entry.gzipBytes` | `packages/bench/src/max-size.spec.ts` and `packages/mermaid-max/src/cdn-build.spec.ts` in `pnpm check`; reported by the bench (`max-size`) |

Measured at the M3.5 close-out (2026-11-05, #232): loaded 110.9 KB (113550 B, 10 files), core 78.0 KB (79871 B, 7 files), CDN loader `mermaid.min.js` 0.9 KB (917 B). Diagram packages still have no budget of their own (D59). M3.5 had no size-reduction pass; the 80 KB below was the M1 target.

**Stable core chunking (D313).** esbuild assigns each module to the chunk of the exact set of entry points that reach it, and each lazily imported diagram is an entry point. Left alone, core's modules shared with diagram chunks split by importer set (svg + text, layout, parser-kit, limits each in their own file), and a diagram with a new pattern of core imports split them again, about 300–450 B gz each time. The bench's production bundle and the CDN build therefore bundle twice (`packages/bench/src/stable-chunks.ts`): the first pass finds core's shared modules, and the second appends a bare `import` of each to every lazily imported entry. Core is then the entry plus one shared chunk whichever diagrams exist, and a new diagram costs core its registry row (17–54 B gz), which `packages/bench/src/core-chunks.spec.ts` checks with stub diagrams. The CDN build's `language` entries are anchored, as a group, only to the shared modules they already use. Integrators' bundlers are not affected. Measured on 2026-11-06 (wave 1 without quadrant): core 90.8 KB (92942 B, 2 files), core + flowchart (static) 125.0 KB (127961 B, 5 files), CDN ESM closure 91.1 KB (93297 B, 3 files).

**Graph layout.** A first-party graph plugin spreads `graphLayout` from `@mermaid-js/core/layout`. This declares its layout kind and brings core's `layered` engine with the plugin, including for synchronous rendering, text output and fallback (R-API-2, D173, D179). C4 uses the engine directly. Other custom layouts take units and geometry from `@mermaid-js/core/layout/runtime` so they can load without the engine. When a registered graph has no engine from this copy of core, the registry loads its own before publishing the plugin. A registered override of the name `layered` remains separate.

**Parallel CDN imports.** The CDN build records each diagram entry's static dependencies after chunk naming, excluding files already in the initial closure. The browser starts those imports with the diagram so fetching the engine takes no extra discovery round. Only the named entry contains the lists.

**Shared helpers in lazy chunks.** The second pass also groups helpers that load together on the first diagram render. The diagram group covers the parser kit, shared parser helpers, the SVG document and label handling. The extension group covers SVG, text and AST helpers. Mermaid combines the two groups. Mermaid Max keeps them separate so that preloading an extension can load its helpers without fetching the diagram parser and document renderer.

Flowchart and agentflow share their parser and node paint. The state lexer stays with its re-export. An ASCII render loads the diagram plugin as well as the text backend. When both entries share several layout or rendering modules, the plan keeps those modules with the plugin. An SVG render still loads no ASCII backend.

The plan processes lazy imports and CDN `language` entries separately. Each set of entries can share only helpers that at least one of its members already imports statically. It excludes modules already shared with core, including when benchmarking an older revision that loaded more helpers up front. An entry that reaches a remaining helper gets bare imports of the helpers in its group. This keeps rendering code out of the editor entries (R-LANG-8) and preserves the initial core closure (D313). The bench checks the emitted groups and extension preloads in `max-size.spec.ts` and the overlap with core in `core-chunks.spec.ts`.

**M1 estimate, core + flowchart ≤ 80 KB gz** (superseded by the table above). These were estimates, to be tracked from the first PR. The compare renderer's whole core + flowchart is 57 KB gz, and its flowchart parser alone is 7.2 KB.

| Part | Budget (gz) |
| --- | --- |
| preprocess + YAML + config resolve + limits | 6 KB |
| parser kit | 2 KB |
| text: label layout + measurer + metric tables | 6 KB |
| layout: layered + compound | 18 KB |
| svg: writer + style/url/colour + theme specs (5) | 8 KB |
| flowchart: lexer/parser/model | 9 KB |
| flowchart: shapes (all v12 shapes) + edges + renderer | 16 KB |
| mermaid: API + registry + DOM adapter | 5 KB |
| **Total / headroom** | **70 KB / 10 KB** |

Shapes are the biggest risk, because v12 has 113 of them. If they go over budget, split rare shapes into a lazily loaded chunk. The tree-backed writer (§7.1) and the extension hook runner add an estimated 1–2 KB to core.

Only core has its own published size budget (R-PERF-8, D59, D161). Later diagram packages are optional plugins and have none for now; R-PERF-1 still holds for core + flowchart.

**Speed:**

- **Per-stage timing:** `bench` wraps each stage with `performance.now()` behind a build flag that is compiled out of production (R-PERF-5).
- **Fixtures:** the #8635 / compare set plus the 158-diagram corpus (R-PERF-6).
- **Regression baselines** are stored per runner (O-4).

**Rules carried over from the reference implementation:**

- no work in module scope;
- typed arrays in layout;
- no per-call config cloning;
- lazy source-map and metric unpacking;
- fast-path escaping and labels.

## 15. Milestone M1 work breakdown (→ tickets)

| # | Work item | R-ids | Depends |
| --- | --- | --- | --- |
| 1 | Branch scaffolding: delete v12 sources, create packages, lint rules (DOM ban, import boundaries, console ban, regex lint), CI skeleton | R-ARCH-9, R-PLUG-1 | – |
| 2 | `bench` package from approaches harness + size/stage gates | R-PERF-1…7, R-TEST-7 | 1 |
| 3 | `conformance` package: oracle runner, normaliser API, divergences, `PARSE_FIXTURE_PATH` mode for QA's external corpus runs | R-COMPAT-2…4, R-TEST-1…3 | 1 |
| 4 | Preprocess (no text rewrites) + front-matter parser + YAML | R-COMPAT-6, R-PARSE-7 | 1 |
| 5 | Parser kit, AST types and ids | R-PARSE-2…5, -8 | 1 |
| 6 | Config: schema move, `x-mermaid` annotations, gen-config, resolveConfig, generated config reference | R-CONF-* | 1 |
| 7 | Flowchart lexer + parser + FlowModel + AST, oracle-green | R-COMPAT-2/3, R-PARSE-3/4/8 | 3,4,5 |
| 8 | Measurer interface + table measurer + gen-metrics + canvas measurer | R-TEXT-4…7, -9 | 1 |
| 9 | Label layout (markdown incl. bullets, HTML subset, wrapping) | R-TEXT-1…3, -8, -11 | 8 |
| 10 | Layered + compound layout port, DDLT-style tests | R-LAYOUT-1…6 | 1 |
| 11 | SvgWriter (streaming + tree backing, `SvgTree` view), url/style/colour safety, `securityLevel`, allow-list test | R-SVG-1, R-SEC-1…4, -6 | 1 |
| 12 | Theme specs incl. redux and shape tokens, derivation DSL, CSS vars | R-THEME-* | 11 |
| 13 | Flowchart renderer: shapes, edges, clusters, labels, links, `data-ast`, a11y | R-LAYOUT-4, R-SVG-*, R-A11Y-*, R-PARSE-8 | 7,9,10,11,12 |
| 14 | `mermaid` API: render/prepare/renderSync/preload/parse/initialize, Registry, errors and messages | R-API-1…5, R-ERR-* | 6,13 |
| 15 | DOM adapter: run, mount, error image, `afterMount` | R-API-6/7, R-ERR-3 | 14 |
| 16 | Limits + fuzz + stress suites | R-SEC-5, -7 | 7,13 |
| 17 | Visual baseline + gallery | R-TEST-5/6 | 13 |
| 18 | MIGRATION.md + generated config reference | R-COMPAT-9 | 6,14 |
| 19 | Release pipeline: changesets pre mode, private publish, public gate | R-REL-* | 2,14 |
| 20 | Flowchart grammar file + gen-grammar (reference parser, sentence generator, highlighters, syntax doc) + differential CI test | R-PARSE-9 | 5,7 |
| 21 | Extension plugin API: manifest `kind`, hook runner, fixture extension plugin | R-PLUG-2/3 | 11,14 |
| 22 | Interactions plugin: callbacks, `bindFunctions`, moved config keys | R-PLUG-9, R-SVG-5 | 15,21 |
| 23 | Non-graph contract check: a stub non-graph plugin (Sankey or pie) with its own layout type L and a postLayout fixture hook, in a type-level + runtime test, so the plugin API can't silently become flowchart-only | R-PLUG-1/2, R-ARCH-3 | 14, 21 |

R-COMPAT-10 (drop-in upgrade) and R-ASCII-5 are not M1 work: the first is release step two, the second lands with M2 (§6.3).

The parallel tracks after item 1:

- (2, 3), (4, 5, 6), 8→9, 10, 11→12 can all run side by side.
- Item 13 is the join point. 20 runs alongside 7; 21→22 follow 14/15.

## 16. ADRs to write

| ADR | Title | Status |
| --- | --- | --- |
| ADR-1 | Hand-written parsers with a parser kit; Chevrotain/jison as test oracles only | from D14 |
| ADR-2 | DOM-free core; measurement via injected `Measurer` | from D4, D17 |
| ADR-3 | Typed `SvgWriter` with a streaming backing and a compact tree backing (used only when `postRender` hooks exist) | **⚠ reading of D35, D52** |
| ADR-4 | Theme = v12 vocabulary as CSS vars; derivation DSL compiled to `color-mix(in srgb)` + identical JS fallback; `cssVariables:false` for non-browser consumers | from D20, D39, ⚠ §8.2 |
| ADR-5 | Default font and its tables: not written as an ADR; decided in D895 | from D73, D895 |
| ADR-6 | Plugin manifest, loading paths and detector order ([written](adr/0006-plugin-discovery.md), M3.5; rewritten for D585–D590) | from D40, D41, D162, D163, D166, D167, D585–D590 |
| ADR-7 | Layered layout port from the reference implementation; layout interface; measurement before layout | from D18 |
| ADR-8 | Parity oracle and divergence list | from D15, D16 |
| ADR-9 | Two-phase rendering: `prepare` / `renderSync` / `preload`, resource discovery | from D51 |
| ADR-10 | Extension plugins and hooks; interactions plugin | from D47, D52 |
| ADR-11 | Normative grammar files and generated dev-only tooling | from D54 |
| ADR-12 | AST ids and the `data-ast` source ↔ diagram mapping | from D53 |
| ADR-13 | Unit profile: layout depends on measurer + `UnitProfile`, every length constant in builder and engine comes from it | from D77 (M2) |
| ADR-14 | Text output: diagram `ascii` hooks over the shared layout, `core/ascii` kit, snapped stepped routes with a repair router | from D76, D78 (M2) |

## 17. Points for review

1. **§7.1 / ADR-3:** one typed writer, streaming by default, tree-backed only when a `postRender` hook is registered. It gives the same safety and keeps the fast path. Confirmed 2026-11-02.
2. **§8.2:** the new `output.cssVariables: false` option for SVG-to-PNG and other non-browser pipelines. Confirmed 2026-11-02.
3. **§5.2:** metric tables for Trebuchet MS, Verdana and Arial to keep v12's default font. `system-ui` is ruled out as the default: it maps to a different face per OS (and per Linux desktop), so no single metric table can match it and the table measurer would be wrong everywhere but one platform. Decided 2026-11-02: Trebuchet MS / Verdana / Arial tables for M1. The final default is settled before the 13.0 release, and changing it means regenerating metric tables and baselines, not changing code. Settled 2026-12-09 (D895): `Arimo, Arial, "Liberation Sans", Helvetica, sans-serif` for every theme; the Trebuchet MS and Verdana tables leave core.
4. **§3 / §12.3:** `RenderResult.bindFunctions` is set only by the interactions plugin. The field is already optional in v12's RenderResult type, so v12 call sites written as bindFunctions?.(el) keep working either way: without the plugin the call is a no-op, and with it click callbacks work as before. Call sites that call it unguarded need the plugin installed. Confirmed 2026-11-02.
5. **§7.2:** keep v12 class names (`nodes`, `edgePaths`, `node`, …) rather than new ones. Confirmed 2026-11-02.
6. **§4.2:** AST ids are semantic (`n:A`, `e:A>B#2`, `s:id`, `st:3`), not offset-based, so they survive edits and editors keep UI state across re-parses. Decided 2026-11-02.
7. **§12.3:** the interactions plugin resolves callback names on `window`, as v12 did. Decided 2026-11-02: keep resolving callback names as v12 does, for compatibility. The safeguard stays as §12.3 describes it: the lookup only exists when the integrator installs the plugin. Amended 2026-11-12 (D554): the integrator must also set `securityLevel: 'loose'`, as in v12.
8. **§6.1 / §12.1 / §12.2:** layout output is generic per plugin (`L`). `LayoutModel` is the contract for graph diagrams only. `postLayout` hooks get `{ kind, diagram, layout }`, and M1 item 23 keeps a non-graph stub in CI. Confirmed 2026-11-02.
