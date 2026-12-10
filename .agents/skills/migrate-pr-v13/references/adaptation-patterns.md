# Adapting v12 PR patterns to Mermaid v13

Reference for Step 3 and Step 4 of `migrate-pr-v13`. Read only the section(s) that match the PR you are porting.

## 1. Parser and syntax changes (Jison / Langium → parser kit)

v13 has no Jison and no Langium runtime. Every diagram package owns a hand-written lexer and parser under `packages/diagram-<pkg>/src/parser/` built on `@mermaid-js/core/parser-kit` and `@mermaid-js/shared/parser/*`.

- **Locate the exact parser layer:**
  - Lexical change (whitespace, escapes, quotes, tokens, keywords): `src/parser/tokens.ts` and `src/parser/lexer.ts` (some diagrams use `@mermaid-js/shared/parser/state`, `table`, `rule`, `tree`, or `flow`).
  - Grammar / statement rule change: `src/parser/parser.ts` and `src/parser/ast.ts`.
  - Semantic / model building change (what v12 did inside `*Db.ts` actions): `src/parser/convert.ts` and `src/model.ts`.
  - Diagram detection header change: `src/parser/detect.ts` AND the `mermaid` manifest in `packages/diagram-<pkg>/package.json`.
- **Never throw on invalid syntax.** Record diagnostics in `ParseResult` with accurate source ranges into the original `text` (preprocess never rewrites offsets).
- **Keep grammar and editor tooling in sync:**
  - If syntax tokens or rules changed, update `packages/diagram-<pkg>/grammar/<type>.ebnf` (and `*.sample.mmd` / `*.agree.mmd` if appropriate), update `src/facet/` for completions/hover if relevant, and run `pnpm regen`.
  - Code reachable from `src/language.ts` (`src/parser/`, `src/facet/`) must never import `src/layout/`, `src/render/`, or `src/plugin.ts`.
- **Check v12 parity:** run `pnpm vitest run packages/conformance/src/<type>`. If the PR fixes a v12 parser bug (so v13 now accepts or parses something differently from the frozen v12 capture), record a one-sentence entry in `packages/conformance/divergences/<type>.json` explaining why.

See `packages/docs/community/new-diagram-parser.md`.

## 2. Diagram db, layout, and rendering changes (d3 → model + layout + SvgWriter)

v12 mixed parsing state (`*Db.ts`), DOM measurement (`getBBox()`), layout, and d3 SVG mutation. v13 splits them cleanly:

- **Model (`src/model.ts`):** plain, `structuredClone`-safe data in source order. No functions, no DOM references, no module-level mutable state (`let`/`var` at top level is forbidden by ESLint).
- **Layout (`src/layout/`):** all text measurement and geometry happen here.
  - Measure labels with `layoutLabel()` from `@mermaid-js/core/text` (using `ctx.measurer`), never DOM elements.
  - For graph diagrams (`layoutKind: 'graph'`), build a `LayoutGraph` with measured boxes and call `ctx.layout(graph)` to receive a `LayoutModel`. Do not call a layout engine by name from a diagram package.
  - For custom diagrams (`layoutKind: 'custom'`), compute every coordinate and size in `layout(model, ctx)` and return a plain layout object.
  - Keep `src/layout/invariants.ts` passing (no `NaN`/non-finite coordinates, no unintended overlaps or out-of-bounds boxes).
  - Watch complexity and work limits: v13 enforces linear-time stress gates (`*stress*.spec.ts`, R-SEC-5) and `maxLayoutWork` step caps (D542), so v12 multi-pass or quadratic retry loops often need an $O(V + E)$ / linear-time algorithm in v13.
- **Render (`src/render/`):** pure emission through `SvgWriter` (`w.open`, `w.leaf`, `w.label`, `w.close`).
  - Never build SVG markup by concatenating strings.
  - Never cast to SVG brand types (`SafeColor`, `SafeUrl`, `Paint`, `Transform`, `StyleText`). Produce them via `@mermaid-js/core/svg` helpers (`checkColor`, `checkUrl`, `checkStyle`, `px`, `translate`, `pathBuilder`, `styleText`) or read them from `ctx.theme`.
  - Prefix every SVG `id` with `ctx.idPrefix`.
  - If the diagram package supports ASCII output (`src/ascii.ts`), check whether the model or layout change affects `src/ascii/` too.

## 3. Styling and theme changes (`styles.js` → theme variables)

v12 built per-diagram `<style>` strings in `styles.js` and often checked `theme === 'dark'` or `look === 'handDrawn'`.

- **Never branch on theme name or `look` inside a diagram package.** Express every theme difference as a theme variable.
- Read colours, numbers, and fonts via `ctx.theme.color(name)`, `ctx.theme.number(name)`, `ctx.theme.value(name)`, and `ctx.theme.font()`.
- For a diagram-specific variable, declare it in `packages/diagram-<pkg>/src/theme/vocabulary.ts` (and its derivation rules in `src/theme/`) and run `pnpm regen`.
- For a global theme change across all diagrams, edit `packages/core/src/theme/specs/<theme>.ts` or `packages/core/src/theme/vocabulary.ts` and run `pnpm regen`.
- Check theme specs: `pnpm vitest run packages/conformance/src/diagram-themes.spec.ts packages/conformance/src/theme-contrast.spec.ts`.

## 4. Config and preprocessing changes

v12 had global `getConfig()` / `setSiteConfig()` and `packages/mermaid/src/schemas/config.schema.yaml`.

- Every stage receives a deeply frozen `ResolvedConfig` via `ctx.config`. Never read or mutate global config.
- To add or change a config key:
  1. Edit `packages/core/schema/config.schema.yaml` (for core or diagram section schema) and/or the plugin's `configDefaults` (or a layout/extension plugin's `config` fragment).
  2. Run `pnpm regen` to regenerate `packages/core/src/config/generated/` and each diagram's `src/generated/`.
  3. Remember security-level keys (such as `securityLevel`) can only be set by the host application through `initialize()`, never by diagram front matter or directives.
- For front matter or `%%{init}%%` directive parsing changes, edit `packages/core/src/preprocess/` and keep source offsets intact.
- Run `pnpm vitest run packages/core/src/config packages/core/src/preprocess packages/mermaid/src/config-layers.spec.ts`.

## 5. Shared shapes, edges, and arrowheads

v12 kept shared rendering utilities in `packages/mermaid/src/rendering-util/`. In v13:

- Code needed by **every** diagram type lives in `packages/core` (watch the core bundle size budget in `packages/mermaid/size-budget.json`).
- Code shared by **two or more** diagram packages lives in `packages/shared` as a focused subpath (see `packages/shared/README.md`). Never copy helpers between two `diagram-*` packages, and never create a root barrel in `packages/shared` (bundlers split per subpath).
- Multi-diagram node shapes live in `packages/shared/src/shapes/{kit,basic,extended}.ts` (see `packages/docs/adding-new-shape.md`); diagram-specific v12 box shapes (`classBox.ts`, `erBox.ts`, `composite.ts`) moved into their owning `packages/diagram-<pkg>/src/layout/` and `src/render/` (with layout-enlarged nodes handled via `grownBox()` from `@mermaid-js/shared/layout/grown`, D785).
- Edge routing paths, tags, and arrowheads live in `packages/shared/src/svg/{route,graph,arrowheads}.ts`.
- Line hops live in `packages/core/src/layout/hops/`.
- Always run `pnpm test` and `pnpm vitest run packages/bench/src/core-size.spec.ts` after changing `packages/core` or `packages/shared`.

## 6. Layout engine changes

- Built-in engines live in `packages/core/src/layout/{layered,tree,grid,compass,swimlane}/`.
- External / optional engines live in `packages/layout-elk/` (published) and `packages/layout-tala/` (private).
- Every layout engine implements `type LayoutEngine = (graph: LayoutGraph, ctx?: LayoutContext) => LayoutModel` synchronously, without touching the DOM, measuring text, or reading a diagram's model.
- A new layout algorithm (such as a v12 PR adding a folder under `layout-algorithms/`) should be built as a `LayoutEngine` + `LayoutLoader` — either in its own package or (only with maintainer agreement) as a lazy chunk in `packages/core/src/layout/`. See `packages/docs/community/layout-makers-guide.md`.

## 7. Optional extension plugins (DOM, HTML labels, interactions, icons, math, hand-drawn)

Features that were built directly into `mermaid` in v12 are opt-in `ExtensionPlugin` packages in v13:

| Feature in v12 | v13 package | Hooks / surfaces |
| --- | --- | --- |
| `htmlLabels: true`, DOMPurify HTML in labels | `packages/plugin-html-labels` | `label`, `resources`, `afterMount`, `config` |
| `click` callbacks, actor menus, hover highlights | `packages/plugin-interactions` | `postParse`, `afterMount`, `claims`, `config` |
| `fa:fa-…` and Iconify icon packs | `packages/plugin-icons` | `inline`, `glyphs`, `postRender`, `resources`, `claims` |
| `$$…$$` KaTeX math in labels | `packages/plugin-math` | `inline`, `resources` |
| `look: 'handDrawn'` / roughjs outlines | `packages/plugin-hand-drawn` | `outline`, `postLayout`, `config` |
| Node `package.json` auto-registration | `packages/plugin-autoload` | Manifest scanner |

When a v12 PR fixes a bug in one of these features:
1. Port runtime/DOM behaviour into the corresponding `packages/plugin-*` package (and its `*.spec.ts` / `e2e/dom/` specs); edit `packages/diagram-*` only if the diagram fails to emit the AST or `data-id` anchor contract the plugin consumes (never add DOM code to `packages/core` or `packages/diagram-*`).
2. Verify behaviour both with and without the plugin registered: core rendering must remain DOM-free and safe without the plugin.
3. See `packages/docs/community/plugin-makers-guide.md`.

## 8. New diagram type PRs

A v12 PR adding a new diagram under `packages/mermaid/src/diagrams/<new>/` cannot be moved as-is:
- First verify maintainer approval (`NEEDS_DECISION` if the syntax/proposal is not approved).
- Build a standalone `packages/diagram-<name>/` package following `packages/docs/community/new-diagram.md` and `packages/docs/community/new-diagram-parser.md`.
- Register it through its `package.json` `mermaid` manifest + `workspace.yaml` and run `pnpm regen` rather than editing shared registries by hand.

## 9. Docs-only PRs

In v12, contributors edited `packages/mermaid/src/docs/...` and ran `pnpm docs:build` to copy into root `docs/`.
- In v13, edit **only** `packages/docs/...`. Drop all edits to `packages/mermaid/src/docs/` and root `docs/`.
- Keep `.cspell/` dictionary additions if the new terms are used in code or checked files.
- Verify the wording still applies to v13 (for example, do not document removed options like `dompurifyConfig` or v12-only paths).
- No changeset is needed for docs-only PRs.

## 10. Tests, fixtures, conformance, and changesets

- **Unit tests:** run in plain Node with Vitest and no DOM shim (`jsdom` is gone). Test through `createMermaid().render()` or `renderSync()` in `packages/mermaid/src/<type>.spec.ts`, or through the package's own entry in `packages/diagram-<pkg>/src/**/*.spec.ts`.
- **No inline diagram lists:** put reusable diagram inputs in `e2e/diagrams/<type>/<tier>/*.mmd`, not big arrays inside a spec.
- **No screenshot-for-numbers:** assert coordinates, sizes, attributes, classes, and warnings in unit specs.
- **Fixtures:** run `visual:hashes` before and after. Add a new `.mmd` fixture only when no existing fixture covers the visual change; place bug-fix regressions in `nightly-check/`, never `pr-check/` or `baseline/`.
- **Conformance:** `packages/conformance` compares against captured v12 outputs in `packages/conformance/captured/v12/<type>.jsonl`. Adding a fixture may require `pnpm --filter @mermaid-js/conformance capture:v12 <type>`, updating hardcoded fixture-count assertions in `packages/conformance/src/<type>/*.spec.ts`, and (if `yaml-tree.spec.ts -u` is run) reverting any unrelated `yaml-tree/<other-type>.txt` files it pins. Record intentional differences from v12 in `packages/conformance/divergences/<type>.json` (parser/model parity) or the diagram's dedicated parity allowlist (e.g. `schedule-parity.spec.ts`), plus `v13/docs/migration/` + `pnpm regen`.
- **Changeset:** create `.changeset/<name>.md` naming only the changed published v13 package(s), e.g.:
  ```md
  ---
  '@mermaid-js/diagram-sequence': patch
  ---

  Accept trailing whitespace at the end of sequence statement lines
  ```
  Dependent packages (including `mermaid`) are version-bumped automatically at release time.
