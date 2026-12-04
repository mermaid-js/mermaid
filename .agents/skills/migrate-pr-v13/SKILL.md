---
name: migrate-pr-v13
description: Evaluate an open Mermaid v12 pull request or branch against v13 and either prepare a close/supersede verdict or port the change onto v13's package and plugin architecture. Use when migrating, porting, rebasing, or triaging a v12 pull request targeting develop onto Mermaid v13.
---

# Migrate a v12 pull request to Mermaid v13

Mermaid v13 is a ground-up rewrite with a new package layout, a pure DOM-free pipeline (`text → preprocess → detect → parse → layout → render → SVG string`), hand-written parsers, `SvgWriter`, theme variables, and optional extension/layout plugins. Never `git rebase`, `git merge`, or `git cherry-pick` a v12 pull request directly onto v13. Instead, evaluate whether the underlying problem still applies on v13, then either prepare a clear close verdict or port the intent cleanly onto v13.

Argument: a pull request number or URL on `mermaid-js/mermaid`, or a local branch/commit based on v12 `develop`.

## Guardrails

- **Evaluate before coding.** Prove whether the bug or need still exists on v13 before writing any implementation.
- **Ask before every outward GitHub or git-remote write.** Draft comments, close explanations, and PR descriptions for the user to review. Run `gh pr close`, `gh pr comment`, `gh pr create`, or `git push` only after explicit user approval.
- **Pass `-R mermaid-js/mermaid` to every `gh` command** so multiple remotes cannot target the wrong repository.
- **Keep every v13 gate intact.** Never loosen a bundle size budget (`packages/mermaid/size-budget.json`), a lint rule, `eslint-suppressions.json`, `.fallowrc.json`, `.fallow-baseline/`, or a test bar to make a port pass.
- **Respect single sources of truth.** Edit source schemas, EBNF grammars, manifests, and theme vocabularies, then run `pnpm regen`. Never hand-edit `generated/` files.

## Step 1: Extract the v12 PR intent

Inspect the pull request (or local branch) and capture its *purpose*, not just its patch lines.

- For a GitHub PR:
  ```bash
  gh pr view <n> -R mermaid-js/mermaid --json number,title,body,state,baseRefName,headRefName,headRepository,author,files,comments
  gh pr diff <n> -R mermaid-js/mermaid
  ```
  Also inspect any linked issue (`gh issue view <id> -R mermaid-js/mermaid`).
- For a local v12 branch:
  ```bash
  git log --oneline origin/develop..<branch>
  git diff --stat origin/develop..<branch>
  git diff origin/develop..<branch>
  ```

Classify the PR into one primary category (some PRs span two):
1. **Bug fix** (parser, layout, renderer, theme, config, API, DOM)
2. **Syntax or feature enhancement** (new syntax, option, shape, layout behaviour)
3. **New diagram type, layout engine, or extension plugin**
4. **Docs-only** (user docs, community integrations, spelling)

Extract the minimal reproducer diagram(s), config/front matter, and expected vs actual output from the PR tests and linked issue.

**Done when:** you have stated the PR category, linked issue(s), every v12 file changed, and a concrete minimal reproducer (or feature/doc goal).

## Step 2: Evaluate validity on v13

Test the PR's case directly against the current v13 checkout before mapping any files.

- **Bug fix / parser / layout / render:** run the reproducer through `createMermaid().render()` in plain Node (using a small temporary vitest test or `pnpm exec tsx -e …` importing from `packages/mermaid/src/index.ts`, or inspecting existing specs and `e2e/diagrams/` fixtures). Inspect the returned `svg`, `warnings`, `diagramType`, or thrown `MermaidError`.
  - If the bug depends on browser behaviour (`run()`, `mount()`, HTML labels, interactions), inspect `packages/mermaid/src/dom.ts`, `packages/plugin-html-labels/`, `packages/plugin-interactions/`, and `e2e/dom/`.
- **Syntax / feature / config / theme:** check whether v13 already implements it, whether v13 intentionally changed or removed the feature in `v13/docs/MIGRATION.md`, `v13/docs/DECISIONS.md`, or `v13/docs/decisions/`, and whether a new feature already has maintainer approval in its linked issue.
- **Docs-only:** check whether the target page exists under `packages/docs/` and whether the v12 wording still matches v13 behaviour.

Assign exactly one verdict:

| Verdict | Meaning | Next action |
| --- | --- | --- |
| `ALREADY_FIXED` | v13 already handles the reproducer or implements the change with the expected result. | Show the v13 output/evidence. Check if adding a regression test or fixture is still worthwhile; otherwise draft a polite closing comment citing the v13 verification and ask the user whether to close the PR. **Stop here unless the user asks for a regression test.** |
| `OBSOLETE_IN_V13` | The v12 code path, dependency, or option no longer exists in v13 by design (for example: Jison/Langium-specific quirk, d3/jsdom/DOMPurify bug, removed `dompurifyConfig`, `cose-bilkent`/`tidy-tree`, `demos/`, Cypress specs, unported ZenUML, or an intentional divergence recorded in `v13/docs/MIGRATION.md`). | Cite the exact v13 architectural reason or migration note. Draft a polite closing comment explaining why the PR does not apply to v13 (and pointing to the right extension package or doc if applicable), then ask the user whether to close the PR. **Stop here.** |
| `NEEDS_DECISION` | The PR introduces new syntax, a new diagram/layout/plugin, changes v12 semantics, adds a runtime dependency, or conflicts with a v13 design decision without maintainer sign-off. | Summarize the open design question(s) and relevant v13 docs (`packages/docs/community/plugin-makers-guide.md`, `new-diagram.md`, `layout-makers-guide.md`, `v13/docs/DESIGN.md`). **Stop and wait for maintainer/user direction.** |
| `VALID_TO_PORT` | The bug reproduces on v13, or the feature/docs change is valid and applicable to v13. | Continue to Step 3. |

**Done when:** one verdict is selected with concrete evidence from the v13 checkout. If the verdict is not `VALID_TO_PORT`, present the verdict and drafted PR comment and stop.

## Step 3: Map files and design the v13 adaptation

Read the two bundled reference files before editing code:

- Read [`references/file-map.md`](references/file-map.md) to map every v12 file in the PR to its v13 package, source path, spec location, fixture folder, conformance folder, and doc path.
- Read [`references/adaptation-patterns.md`](references/adaptation-patterns.md) for the v13 architectural pattern matching this PR's category (parser, layout, `SvgWriter`, themes, config, `@mermaid-js/shared`, optional `plugin-*`/`layout-*`, tests, fixtures, docs).

Consult the repository's contributor guides when the change touches a specialised area:
- Overall pipeline, import boundaries, and purity rules: `packages/docs/community/architecture.md`
- Folder reference: `packages/docs/community/repo-layout.md`
- Tests, conformance, and `visual:hashes`: `packages/docs/community/testing.md`
- Writing parsers / new diagrams / shapes / layouts / plugins: `packages/docs/community/new-diagram-parser.md`, `new-diagram.md`, `../adding-new-shape.md`, `layout-makers-guide.md`, `plugin-makers-guide.md`

Verify every architectural constraint before writing code:
- **Package boundaries:** `core` imports nothing; `shared` imports only `core`; `diagram-*` imports only `@mermaid-js/core` and `@mermaid-js/shared/<subpath>` (never another `diagram-*`); `mermaid` imports only `core` and `diagram-*` (never `shared`).
- **Purity:** no browser globals, no `node:` modules, no clock (`ctx.now` instead), no global config (`ctx.config`), no `console` (`ctx.warn`), no top-level `let`/`var` in `diagram-*`, `plugin-*`, or `layout-*`, no `enum`, type-only imports use `import type`.
- **Safety & theming:** all SVG goes through `SvgWriter` with checked constructors (never raw HTML/SVG strings or casts to SVG brand types); diagrams never branch on theme name or `look` (use theme variables).
- **Bundle size:** keep diagram-specific code out of `packages/core` and `packages/mermaid`; keep rendering code out of a diagram's `./language` entry.

**Done when:** every changed v12 file is either mapped to a specific v13 target file or explicitly dropped with a reason (for example `demos/`, duplicated root `docs/`, Cypress specs), and the test plan is stated.

## Step 4: Port onto a clean v13 branch

1. **Create a clean branch** from the current v13 target branch (`develop` once v13 has merged, or `mermaid-v13` beforehand):
   ```bash
   git switch -c <type>/<issue-or-pr>_<short-name> <v13-base-branch>
   ```
   If the author wants to update their existing PR branch in place, finish and verify on the clean branch first, then reset/push only after confirmation.

2. **Write a failing test first (red).**
   - For public rendering/API behaviour: add a `*.spec.ts` test beside the target module or in `packages/mermaid/src/<type>.spec.ts` calling `createMermaid().render()` or `renderSync()`.
   - For lexer, parser, layout invariant, or unit-level seams: place `*.spec.ts` beside the source file inside the owning package (`packages/diagram-<type>/src/...`, `packages/core/src/...`, `packages/shared/src/...`, `packages/plugin-*/src/...`, `packages/layout-*/src/...`).
   - Run the spec and confirm it fails for the expected reason.

3. **Implement the change in v13's architecture.**
   - Apply the pattern from [`references/adaptation-patterns.md`](references/adaptation-patterns.md).
   - If you edited a config schema (`packages/core/schema/config.schema.yaml`), grammar (`grammar/*.ebnf`), theme vocabulary (`src/theme/vocabulary.ts`), package manifest (`package.json` `mermaid` field), or `workspace.yaml`, run `pnpm regen` and include the generated files.
   - If you changed user documentation, edit only under `packages/docs/` (never the removed `packages/mermaid/src/docs/` or root `docs/` mirror).

4. **Check visual fixtures when SVG output changes.**
   Follow the fixture workflow in `packages/docs/community/testing.md`:
   ```bash
   h=/tmp/visual-hashes && mkdir -p "$h"
   pnpm --silent --filter @mermaid-js/dev visual:hashes "$h/before.json"   # on the base commit
   pnpm --silent --filter @mermaid-js/dev visual:hashes "$h/after.json"    # with your change
   jq -rs '.[0] as $a | .[1] | to_entries[] | select($a[.key] != .value) | .key' "$h/before.json" "$h/after.json"
   ```
   - If existing fixtures already demonstrate the change, do not add a new one; record their paths for the PR body.
   - Otherwise extend a related fixture first, or add a new `.mmd` file under `e2e/diagrams/<type>/nightly-check/` (not `pr-check/` or `baseline/`).
   - If a fixture adds or changes YAML front matter or `@{ ... }` shape data, check `pnpm vitest run packages/conformance/src/yaml-tree.spec.ts` (update only with `-u` when intended).

5. **Add a changeset for published packages.**
   - If any published package changed (anything under `packages/` without `"private": true`), add a `.changeset/<short-name>.md` file (or run `pnpm changeset`) listing **only** the v13 package(s) whose code changed (for example `@mermaid-js/diagram-sequence`, `@mermaid-js/core`, `@mermaid-js/plugin-html-labels` — not `mermaid` unless `packages/mermaid` itself changed).
   - Bump type: `patch` for fixes, `minor` for features. Never `major`.
   - Docs-only, test-only, tool, or private-package changes need no changeset.

**Done when:** the new test passes, generated files are up to date, visual fixture impact is known, and any needed changeset names the right v13 package(s).

## Step 5: Verify against v13 gates

Run the scoped checks for every touched package (replace `pie` with the target type or package):

```bash
pnpm vitest run packages/diagram-pie
pnpm vitest run packages/conformance/src/pie
pnpm --filter @mermaid-js/diagram-pie typecheck
pnpm --filter @mermaid-js/conformance typecheck
pnpm eslint --quiet packages/diagram-pie packages/conformance/src/pie
```

Run additional checks based on what changed:
- **Core or shared code (`packages/core`, `packages/shared`, `packages/mermaid`):** run `pnpm test` and `pnpm vitest run packages/bench/src/core-size.spec.ts`.
- **Browser / DOM / extension plugin (`packages/mermaid/src/dom.ts`, `packages/plugin-*`):** run the matching Playwright spec (`pnpm e2e:dom --project=chromium` or `pnpm exec playwright test ...`).
- **Conformance mismatch:** if a conformance spec fails because a fixture was added, update the v12 recording (`pnpm --filter @mermaid-js/conformance capture:v12 <type>`). If the PR intentionally differs from v12, record a one-sentence entry in `packages/conformance/divergences/<type>.json` (and note it in the PR summary).
- **Formatting, spelling, and structure:**
  ```bash
  pnpm prettier --check <changed-files>
  pnpm lint:spell
  pnpm exec fallow audit --base origin/<v13-base-branch>
  ```
- **Docs-only PR:** run `pnpm prettier --check <changed-files>` (and `pnpm lint:spell` if any `.cspell/` dictionary changed).

**Done when:** every applicable check exits 0, or any failing gate (bundle size budget, fallow finding, conformance divergence) is clearly reported without bypassing it.

## Step 6: Prepare the PR update

Present a concise handoff matching `.github/pull_request_template.md`:
- **Verdict and summary:** what the v12 PR aimed to solve, how it was adapted to v13, and `Resolves #<issue>` (or `Part of #<issue>`).
- **Package & file mapping:** short table of v12 paths → v13 packages/files (including any dropped v12 artefacts).
- **Visual changes:** affected fixture paths from `visual:hashes` (or `None`).
- **Checks run:** exact commands and results.
- **Next step for the user:** whether to force-push the updated branch to the existing PR or open a new PR targeting the v13 base branch with `Supersedes #<old-pr>`, and ask before pushing or calling `gh`.
