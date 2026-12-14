# Review checklists

Each line is a prompt, not the rule. Open the source it names before you report a finding against it. A line marked *(heuristic)* has no written rule behind it: it is where earlier reviews found problems, so a finding from it states the failing case and what goes wrong, not a rule. Rules that a check enforces (eslint, typecheck, knip, fallow, the generated-file check, the specs named in AGENTS.md) are left out: read the check's status instead. What is listed here is what no tool checks, or what a tool checks only in part.

Short source names: **AGENTS** is `AGENTS.md`. **DESIGN** is `v13/docs/DESIGN.md`. **pitfalls** is `v13/docs/agents/port-diagram/pitfalls.md`. **testing** is `packages/docs/community/testing.md`. **contributing** is `packages/docs/community/contributing.md`. **RELEASING** is `v13/docs/RELEASING.md`. A D-id from D633 on is the file `v13/docs/decisions/D<n>.md`; an earlier one is a row in `v13/docs/DECISIONS.md`.

## Every PR

- The escalation check of step 3 is done and each question has a recorded answer. (AGENTS "Escalate decisions"; pitfalls #32, #33)
- No gate is looser: `eslint-suppressions.json` has no new entry, `.fallow-baseline/` is untouched, `.fallowrc*.json` gains no ignore, no wider `allow`, no glob in place of named paths and no raised threshold (one line that registers a new package by name is not loosening), `packages/mermaid/size-budget.json` is unchanged or covered by a decision, no test was deleted or weakened to pass, no workflow step was made to pass. (AGENTS "Never loosen a gate")
- A `// fallow-ignore-next-line` is for a false positive and has its reason on the line above. (contributing, "Structural checks")
- Generated files changed only because their source changed. (AGENTS "Generated files"; `v13/docs/agents/port-diagram/shared-files.md` lists them)
- The PR has one concern. A stacked PR says so at the top of its body and gives the merge order. (pitfalls #34)
- The body is finished: no "to fill in", no claim that the diff or the fixtures contradict, every changed area mentioned. A false claim is 🟡; a placeholder or a stale link is 🟢. Reviewers can verify the goal and acceptance criteria from public evidence. Use `Resolves #<n>` for a public issue fixed in full, `Part of #<n>` for partial work, or the full reference for a legacy ticket. Internal work can omit the issue line. (AGENTS "Issues, branches and pull requests")
- Every D-id, R-id, ADR number and fixture path cited in the body, the commits, the code comments and the docs exists and says what is claimed.
- A change to a published package has a changeset: `patch`, or `minor` only to call a feature out, never `major`; it names the changed packages and not their dependents; one line, written for users. No `version` field or CHANGELOG is edited by hand. CI does not check this. (RELEASING §3; AGENTS)
- A change users can see is documented: in `packages/docs`, or for a config key or theme variable in the generated reference (`v13/docs/config-reference.md`, `v13/docs/theme-variables.md`) and the type's migration fragment. (PR template)
- No new runtime dependency without the maintainer's recorded approval. (AGENTS "Dependencies")
- `.github/workflows` is edited only when the ticket is about workflows. (AGENTS)

## Tests, fixtures and conformance

- The new test fails on the base. A fix whose test also passes without the fix is 🟡. (pitfalls #27; PR template)
- Assertions pin the behaviour: not `diagnostics.length > 0`, not only one branch of the change, no hard-coded geometry that the layout does not promise. *(heuristic)*
- Tests go through `createMermaid().render()` or `renderSync()` unless the area has its own seam. Specs sit beside the source. No `.only`. Test sources are fixtures, not string lists in a spec. (AGENTS "Tests")
- A refactor shows byte-identical output over the corpus, or classifies every difference in the body. (pitfalls #28)
- A change to rendered output names the fixtures that show it, or says why none could. (AGENTS "Visual tests", 5)
- A new `.mmd` fixture: the body shows that no existing fixture covers the change and that the case did not fit an existing one. It is not in `pr-check` or `baseline` only to be photographed on the PR; a regression case is in `nightly-check`. (AGENTS "Before you add a visual test")
- A fixture holds one diagram and has a `description` in its front matter (🟢 when missing). (testing, fixtures section)
- A spec that only renders and takes a screenshot should be a fixture. A behaviour spec takes no screenshot. A picture is not used to test a number, a class or a warning. (AGENTS "Visual tests")
- Timing tests assert ratios with `linearRatio`, in a file named `*stress*.spec.ts`, `*-linear.spec.ts` or `language-budget*`. (AGENTS; testing; pitfalls #5)
- A deliberate difference from v12 has an entry in `packages/conformance/divergences/<type>.json` with a one-sentence reason and an owner, and a line in the type's fragment under `v13/docs/migration/`. The body says why. Divergence entries are keyed by fixture; for a difference that is only a colour, look at how the type's existing entries and its theme spec record one. (AGENTS "Tests"; DESIGN §13.1)
- A fix that makes v13 match v12 where `packages/conformance/src/fuzz/decided.ts`, a divergence or a decision records a deliberate difference updates that record in the same PR, and is flagged as a behaviour change. (pitfalls #32)
- When fixtures changed, `captured/v12/<type>.jsonl` was captured again and the body explains changed lines. One new fixture also replaces hundreds of generated `sentence/<hash>` lines, which is expected: load both versions keyed by `id` and look only at ids present in both whose line differs. (D863)
- Changed `yaml-tree` pins are explained by a fixture change. (AGENTS "Tests")
- Edge cases were run through the v12 oracle, not reasoned about. The runtime wins over a v12 spec. (pitfalls #29; AGENTS "v12 decides syntax")

## Visual and bench evidence

- Argos: the body gives the counts ("4 added, 0 changed"), they match the `argos/mermaid` check of the newest commit, and the change explains every image. The build needs a login: without one, judge from the fixture list in the visual summary and your own render. An unexplained difference is 🔴. (AGENTS "Report only")
- Nightly tiers: the visual job's summary lists changed fixtures in `nightly-check` and `visual-check`. The PR's Argos build does not show them. Report the count and the list as unreviewed: 🟡, or 🔴 when the body says there is no visual change. *(heuristic)*
- Bench comment: report the instruction change against base and the loaded size in exact bytes against `packages/mermaid/size-budget.json`. The comment gives core only as a difference from the base; `core-size.spec.ts` in the unit tests checks it against the budget. With no bench comment, report the status of the `Bench gates` check and say that the numbers are missing. Rounded numbers have hidden an overrun before.
- A budget raise has a decision file that amends the earlier budget decision and gives the number CI measured, and the JSON file's `description` and `decision` fields name it. (DESIGN §14, "Setting a budget")

## Diagram, plugin and layout packages (`packages/diagram-*`, `plugin-*`, `layout-*`)

Most lines apply to all three. A plugin or layout must not copy core's code either: if it needs something core does not export, that is a question for the maintainer, not a copy.

- SVG is built only through `SvgWriter`. No markup from strings. (DESIGN §7)
- No check of a theme name or `look`. A difference between themes is a theme variable. (D152; DESIGN §12.1)
- No helper copied from another diagram package or from core. A second user moves it to `packages/shared`, with the difference as a parameter. (AGENTS "Do not copy code")
- Labels are read only through `readLabel` and `labelSource`. (D797, D798, D801)
- A colour that comes from the diagram text goes through `checkCssColor`; an invalid one is dropped with a warning. (D690, D737)
- Element ids: only the title and description ids and the writer's gradient ids. Everything else uses `data-id`, `data-ast` and classes. Style scopes come from `styleScope(id)`. (DESIGN §7.1; pitfalls #15)
- No length literal in a graph builder: lengths come from the `UnitProfile`. (R-ARCH-3; ADR-13)
- State that must survive a stage is passed along, for example with `ctx.warn`, not kept in a `WeakMap` or at module level. Caches are keyed on content, not on object identity. (R-ARCH-6; D879; pitfalls #23)
- No work in module scope. (DESIGN §14)
- Sorting uses `byCodeUnit`, never `localeCompare`. Time comes from `ctx.now`. (R-ARCH-6; D270)
- No scan of all nodes per node or all edges per edge on a hot path. A loop that the diagram text can lengthen counts `maxLayoutWork` steps. (pitfalls #11, #19; DESIGN §10; D542)
- Malformed input gives diagnostics, never a throw: N errors give N diagnostics, each with a hint and without token or rule names. (R-ERR-4, R-ERR-5)
- Code in `./language` imports no rendering code. (R-LANG-8)
- A `contrast(bg, a, b)` theme rule follows only `bg` live: `a` and `b` are fixed at render time. Check which host variables (`--mermaid-textColor` and others) stop reaching the element, against R-THEME-3. (`packages/core/src/theme/dsl.ts`; D574)
- A new theme variable is in the type's vocabulary and `workspace.yaml`, and in the generated `v13/docs/theme-variables.md`. A theme spec that sets `cssVariables: false` checks values, not the CSS a browser draws. *(heuristic)*
- Per-type entries live in the type's own files (`workspace.yaml`, `conformance/src/<type>/`, `divergences/<type>.json`), not in a shared list. (shared-files.md)
- A port, or one ticket of a port, meets the "Done when" of its ticket in `v13/docs/agents/port-diagram/README.md`.

## Core and shared (`packages/core`, `packages/shared`)

- The change can reach every diagram type. Say which types the changed code serves, and check the visual summary and the conformance status for all of them, not for the type the PR is about.
- `core` gains only what every type needs. `shared` has no root entry; a new subpath is one file or one family that always loads together, and it is added to the table in `packages/shared/README.md`. (AGENTS; `packages/shared/README.md`)
- The size cost is stated in bytes. Code shape matters: class method names survive minification. (pitfalls #31)
- Config is frozen: nothing downstream writes to it. (DESIGN §9)
- A benchmark claim compares against a base built from the same commit, in both orders, with an A/A control. (pitfalls #30)

## Public API and plugins (`packages/mermaid`, `packages/plugin-*`, `layout-*`)

- Compare the exports before and after. A removed or renamed export, a new required config key, or a changed plugin-contract signature is 🔴 unless a decision covers it and the migration notes list it. (DESIGN §12)
- `node:` imports in `packages/mermaid` only in `src/cli.ts` and `src/cli-plugins.ts`. (DESIGN §2)
- A layout manifest never claims `layered`, `dagre` or `tree`. A plugin's config fragment reuses no core key. (ADR-6; DESIGN §12.1)
- No module state in plugins and layouts beyond what `eslint-suppressions.json` already lists. A layout reports a warning with `ctx.warn`, not through a module-level `WeakMap` and a hook, even where an older plugin still does. (R-ARCH-6; D879)

## A new package

- The manifest and `workspace.yaml`, the `files` list, the licence and the entry in `THIRD_PARTY_NOTICES` (generated).
- It is in the publish list and the package counts that the specs in `tools/release` and `tools/workspace` check, and registered by name in `.fallowrc.json`.
- A `.gitignore` exception when it has a `src/generated/` folder.
- It is registered in the dev explorer, and DESIGN §2 (packages) and §12 (plugins) mention it.
- Its changeset has the form RELEASING gives for a first release.
- For a diagram type: the "Done when" lists in `v13/docs/agents/port-diagram/README.md`. *(heuristic, apart from the last two lines)*

## Security

Apply when the diff touches `packages/core/src/svg`, URLs or links, colours or styles from the diagram text, config merging, an integrator-only option, directives or front matter, click callbacks or menus, `packages/plugin-html-labels`, or a workflow; and when it adds or changes code that reads input from outside: a parser, a reader of a binary or other file format, a CLI argument that names a file. Say in the report's "Evidence" whether this section applied, and why.

- Trace each value the author controls to the writer: labels, titles, `classDef` and `style` values, click targets, tooltips, links, image sources, front matter, directives.
- No cast to a brand type outside `packages/core/src/svg`. URLs are `SafeUrl` from `checkUrl`; image URLs use `checkImageUrl`, not the link rules. `data:image/svg+xml` is always refused. (DESIGN §7.1, §10; pitfalls #14)
- A link with `_blank` gets `rel="noopener noreferrer"`. Any other target is dropped with a warning. (R-SVG-4)
- Callbacks and menus bind only when `ctx.securityLevel === 'loose'`. The levels are `strict` (the default), `loose` and `stricter`. (D854)
- Integrator-only and `secure` config keys cannot be set from the diagram text. A config merge skips `__proto__`, `constructor` and `prototype`. (DESIGN §9, §10)
- Animation is only `<animate>` on `stroke-dashoffset`; `mix-blend-mode` is only `normal` or `multiply`. (D606; D392)
- The HTML-labels plugin always runs DOMPurify. `postRender` output is checked against the allow-list again. (D694)
- A new regular expression has no nested quantifier, and a new loop over input is bounded. (DESIGN §10)
- A workflow change asks for no more permissions than it needs, takes diffs from the merge base, and does not run PR code with secrets.
- An integrator-only option stays one: set it from front matter and from a directive and check that it is ignored. (DESIGN §9)

For code that reads input from outside, treat the input as hostile and test with files you craft or mutate, not by reading alone (see [running.md](running.md)): *(heuristic)*

- Every read stays inside the buffer, and an offset or length taken from the input is checked before it is used.
- A count taken from the input (tables, segments, glyphs, tuples, ranges) cannot make a loop run or an allocation grow far beyond the size of the input. Name the small input that shows otherwise, and the time or memory it costs at n, 2n and 4n.
- Decompression has an output limit.
- Work that depends only on a key is not repeated per use of that key.
- A malformed input ends in the tool's own error, with the file named and the usual exit code: not a `RangeError` or `TypeError`, not a stack trace, not a hang, and nothing half-written. A fuzz of a few thousand mutated fixtures shows which errors escape.
- A value that is validated is the value that is used: nothing is accepted that a later stage then reads differently.

## Tools and CI (`tools/`, `.github/workflows`, hooks)

- A gate fails when its tool fails. A step that passes when the tool crashes, times out or prints nothing is 🔴. (AGENTS "Never loosen a gate")
- Numbers are compared exactly, not after rounding.
- The readability limits apply to `tools/*/src` too. (D598)
- The change meets its stated goal and stays in scope.

## Docs and decisions (`*.md`, `v13/docs/`)

- A decision file is named `D<n>.md`, has the heading `# D<n>: <title>`, uses the next free id (check open PRs as well), and ends with an attribution line. A merged decision is not edited: a new one replaces it, and the old one gets the single line `Replaced by D<n>.` Nothing is added to `DECISIONS.md`. (`v13/docs/decisions/README.md`; D636)
- A decision file states what was decided, by whom. One that reads as decided while the question is still open is 🔴.
- Facts in docs and migration notes match the code in the same PR: numbers, formats, parity claims.
- A structural SVG change from v12 is listed in the type's migration fragment with its reason. (DESIGN §7.2)

## Schemas, grammar and manifests

- `pnpm regen` was run and its output is committed. Every schema key has an `x-mermaid` annotation. (AGENTS; `tools/gen-config`)
- A new config key has the v12 default when v12 had the key.
