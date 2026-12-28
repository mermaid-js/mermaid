---
description: 'The Mermaid contributing guide: set up the development environment, run the checks, and send a pull request.'
---

# Contributing to Mermaid

This guide takes you from a fresh clone to a merged pull request. It covers the set-up, the rules the code must keep, the checks to run, and what happens after you open the pull request.

Three other documents go with it:

- [Repository layout](./repo-layout.md) says which folder is what.
- [Architecture](./architecture.md) explains how a diagram goes from text to output.
- [Testing](./testing.md) describes the kinds of test and when each is needed.

## Before you start

- **A bug fix** needs no permission. If there is an issue for the bug, say in the issue that you are working on it. If there is none, open one or describe the bug in the pull request.
- **A new feature, new syntax or a new diagram type** starts as an issue. Agree the syntax and the behaviour with the maintainers before you write code. The issue templates for a [diagram proposal](https://github.com/mermaid-js/mermaid/issues/new?template=diagram_proposal.yml) and a [syntax proposal](https://github.com/mermaid-js/mermaid/issues/new?template=syntax_proposal.yml) ask the questions that matter.
- **Not sure where to begin?** Ask in [Discord](https://discord.gg/sKeNQX4Wtj) or in [GitHub Discussions](https://github.com/mermaid-js/mermaid/discussions).

## Set up {#initial-setup}

You need [Node.js](https://nodejs.org) 22.12 or newer and [pnpm](https://pnpm.io). The file `.node-version` names the Node version that CI uses. The `packageManager` field in `package.json` names the pnpm version; `corepack enable` makes that version available.

1. Fork [mermaid-js/mermaid](https://github.com/mermaid-js/mermaid) and clone your fork.
2. Install the dependencies:

   ```bash
   pnpm install
   ```

3. Check that the tests pass:

   ```bash
   pnpm test
   ```

4. Start the development server. It opens the diagram explorer, which shows every test diagram in the repository and renders your changes as you save:

   ```bash
   pnpm dev
   ```

No build step is needed for any of this. The packages run from their TypeScript sources.

## Create a branch {#contributing-code}

Base your branch on `develop`. Name it after the kind of change and the issue:

```bash
git switch -c fix/1234_arrowhead-on-dotted-edge develop
```

Use `feat/`, `fix/`, `docs/`, `chore/` or `test/` as the prefix.

`develop` holds Mermaid v13 only. A fix for Mermaid 12 is based on the branch `release/12.4.2` and its pull request targets that branch.

## Migrating an open pull request from v12

If you have an open pull request or branch that was written against Mermaid v12 (before the v13 package layout landed on `develop`), do not rebase or merge it directly. Files moved into separate packages, parsers are hand-written instead of Jison or Langium, rendering runs without a DOM through `SvgWriter`, and optional features live in `packages/plugin-*` and `packages/layout-*`.

1. **Check whether the change still applies on v13.** Reproduce the bug or check the behaviour against the current `develop` branch first. If v13 already fixes it, or if the v12 code path no longer exists by design (see `v13/docs/MIGRATION.md`), close the pull request with a short note explaining why.
2. **Port onto a fresh branch if it is still valid.** Create a clean branch from `develop`, map the v12 files to their v13 packages, write a failing unit spec first, and adapt the change to the v13 pipeline and rules below.

The repository ships a cross-agent skill, [`migrate-pr-v13`](../../../.agents/skills/migrate-pr-v13/SKILL.md), that walks through both steps — evaluating validity on v13, mapping files and specs, adapting to the plugin architecture, and running the v13 checks. It follows the open [Agent Skills](https://agentskills.io) format and works across coding agents:

- **Codex, Gemini CLI, Cursor, Copilot, and other Agent Skills tools** discover it automatically at [`.agents/skills/migrate-pr-v13/SKILL.md`](../../../.agents/skills/migrate-pr-v13/SKILL.md).
- **Claude Code** discovers it automatically via the pointer at [`.claude/skills/migrate-pr-v13/SKILL.md`](../../../.claude/skills/migrate-pr-v13/SKILL.md).
- **Any other agent or manual migration:** point the agent at `.agents/skills/migrate-pr-v13/SKILL.md` with your PR number or branch, or read its bundled [v12 → v13 file map](../../../.agents/skills/migrate-pr-v13/references/file-map.md) and [adaptation patterns](../../../.agents/skills/migrate-pr-v13/references/adaptation-patterns.md) directly.

## AI agent guide and skills

To help contributors and maintainers work within Mermaid v13's package layout and architecture rules, the repository ships an agent guide and a set of reusable AI agent skills.

- **Agent guide:** [`AGENTS.md`](../../../AGENTS.md) (referenced by [`CLAUDE.md`](../../../CLAUDE.md)) documents the repository layout, ESLint and architectural rules, test commands, visual fixture workflow, and pull request conventions.
- **Cross-agent discovery:** Shared skills follow the open [Agent Skills](https://agentskills.io) format under [`.agents/skills/`](../../../.agents/skills) so tools such as Codex, Gemini CLI, Cursor, and GitHub Copilot discover them automatically.
- **Claude Code discovery:** [`.claude/skills/`](../../../.claude/skills) exposes the shared skills via pointers to `.agents/skills/` (keeping a single source of truth) alongside Claude Code-specific workflow skills.
- **Manual or other-agent use:** Point any coding agent directly at a skill's `SKILL.md` file, or read the skill instructions and bundled reference docs yourself.

### Available skills

| Skill | Location | What it does |
| --- | --- | --- |
| **`review-pr`** | [`.agents/skills/review-pr/SKILL.md`](../../../.agents/skills/review-pr/SKILL.md)<br />Pointer: [`.claude/skills/review-pr/SKILL.md`](../../../.claude/skills/review-pr/SKILL.md) | Reviews a v13 pull request targeting `develop`, or self-checks your current branch before you mark a PR ready, against repository rules, the linked issue, and runtime correctness. |
| **`migrate-pr-v13`** | [`.agents/skills/migrate-pr-v13/SKILL.md`](../../../.agents/skills/migrate-pr-v13/SKILL.md)<br />Pointer: [`.claude/skills/migrate-pr-v13/SKILL.md`](../../../.claude/skills/migrate-pr-v13/SKILL.md) | Evaluates an open v12 pull request or branch against v13 and either prepares a close/supersede verdict or ports the change onto v13's package and plugin architecture. |
| **`port-diagram-v13`** | [`.claude/skills/port-diagram-v13/SKILL.md`](../../../.claude/skills/port-diagram-v13/SKILL.md)<br />Guide: [`v13/docs/agents/port-diagram/README.md`](../../../v13/docs/agents/port-diagram/README.md) | Recipe for porting a v12 diagram type into a v13 `packages/diagram-<type>` package: ticket breakdown, tokenizer-first parser, v12 oracle parity, renderer, language support, and integration. |
| **`pr-perf-review`** | [`.claude/skills/pr-perf-review/SKILL.md`](../../../.claude/skills/pr-perf-review/SKILL.md) | Maintainer workflow (for the `builder` host) that measures how merging a v13 pull request affects flowchart render speed, output, and bundle size using the short screening profile. |

### Reviewing a PR with `review-pr`

The [`review-pr`](../../../.agents/skills/review-pr/SKILL.md) skill (also available in Claude Code via [`.claude/skills/review-pr/SKILL.md`](../../../.claude/skills/review-pr/SKILL.md)) complements CI, automated bots, and the structural audit by focusing on what automated checks cannot see: architectural decisions that need maintainer sign-off, rules enforced only by convention, whether the implementation matches its linked issue, and how the code behaves when run.

- **Self-check before marking a PR ready:** invoke `/review-pr` with no arguments to review your current branch against `origin/develop`.
- **Review an open PR locally:** invoke `/review-pr <pr-number-or-url>` to generate a structured verdict and findings without posting to GitHub.
- **Post a review comment:** add `post` (`/review-pr <pr-number-or-url> post`) when you want the skill to submit its findings as a GitHub `COMMENT` review.

`review-pr` is report-only — it never edits code, pushes commits, merges PRs, or approves visual diffs. You can also browse its bundled [review checklists](../../../.agents/skills/review-pr/references/checklists.md), [past findings](../../../.agents/skills/review-pr/references/past-findings.md), [report format](../../../.agents/skills/review-pr/references/report-format.md), and [running guide](../../../.agents/skills/review-pr/references/running.md) directly.

## Rules the code must keep

Most of these are enforced by ESLint or by a check in CI. Each one protects a property of the library that users depend on.

| Rule | Reason |
| --- | --- |
| `core` imports no other package. `shared` imports only `core`. A `diagram-<type>` package imports only `core` and `shared`, and never another diagram package. `mermaid-base` imports only `core` and `shared`. `mermaid` imports only `mermaid-base`, `core` and the diagram packages. `mermaid-max` imports only `mermaid`, `mermaid-base` and the plugin and layout packages. | Each diagram type loads on its own. An import between two types would make a page that renders one download both. |
| `core`, `shared` and the diagram packages use no browser global and no `node:` module. | The same code renders in Node, in a web worker and in a browser. |
| The same packages never read the clock. The current time arrives as a parameter. | The same input must always give the same output. |
| No global configuration and no `console`. The configuration arrives as an argument, and a problem is reported as a diagnostic. | Two Mermaid instances on one page must not affect each other, and the caller decides what to do with a problem. |
| A renderer produces SVG through the SVG writer and never by joining strings. | The writer escapes every value. This is what keeps untrusted diagram text out of the markup. |
| A diagram package never tests which theme is active. Every difference between themes is a theme variable. | A new theme then works with every diagram type without changing any of them. |
| No top-level `let` or `var` in a diagram, plugin or layout package. | Module state survives between renders and leaks between instances. |
| Code that a second diagram type needs moves to `packages/shared`. It is not copied. | A fix then reaches every type that uses it. |
| No `enum`. Use a union type. Import types with `import type`. | An enum produces runtime code. A union type and a type import do not. |
| Files in a `generated/` folder are never edited by hand. Change the source and run `pnpm regen`, then commit what it writes. | The next run of the generator would discard a manual edit. |

The repository also limits function length, nesting and complexity. Code that already broke these limits is listed in `eslint-suppressions.json`. New code must keep them; do not add entries to that file.

Ask in the issue before you add a runtime dependency to a published package. `core`, `shared`, the diagram packages, `mermaid-base` and `mermaid` have no third-party runtime dependencies. Four optional packages have one approved dependency each: `layout-elk` (elkjs), `plugin-hand-drawn` (roughjs), `plugin-html-labels` (DOMPurify) and `language-server` (vscode-languageserver). `pnpm check:deps` enforces both.

## Write tests

A change in behaviour comes with a test that fails without it. Tests are `*.spec.ts` files beside the source and run in plain Node. Test through the public API, `createMermaid().render()`, unless the area has a narrower entry point of its own.

A change in rendered output must be visible in a diagram under `e2e/diagrams/<type>/`. Often an existing one already shows it. [Testing](./testing.md) explains how to find out, and when to add a new one.

## Run the checks

While you work on one package, run its own checks. They take well under a minute. This example is for the pie diagram; replace `pie` with your type:

```bash
pnpm vitest run packages/diagram-pie            # the package's tests
pnpm vitest run packages/conformance/src/pie    # compatibility tests for that type
pnpm --filter @mermaid-js/diagram-pie typecheck
pnpm eslint --quiet packages/diagram-pie
```

For another package, use its folder and its name, for example `pnpm vitest run packages/core` and `pnpm --filter @mermaid-js/core typecheck`.

The full set is slower and is what CI runs:

```bash
pnpm check:static     # ESLint, Prettier, spelling, unused code, types, dependency and licence checks
pnpm test             # every unit test
pnpm check            # both of the above
```

`git push` runs a hook that checks the files your push changes. It takes about a minute. It does not run the unit tests or the build, so run `pnpm test` yourself before you push a change to code that several packages use.

## Add a changeset

A pull request that changes a published package adds a changeset. The changeset becomes the line in the changelog.

```bash
pnpm changeset
```

- **Packages:** choose the packages whose code you changed. Do not add the packages that depend on them; that happens automatically.
- **Bump type:** `patch`. Use `minor` only for a new feature you want called out. Never `major`.
- **Summary:** one line written for users, for example "Fix arrowheads on dotted edges".

A change to tests, documentation, tools or a private package needs no changeset. Never edit a `version` field or a `CHANGELOG.md` by hand.

## Size and speed budgets

Mermaid is loaded on a very large number of pages, so the size of the bundle and the time to render are treated as features. Both have limits, and CI measures every pull request against them.

- **Size.** The code that loads before any diagram is drawn has a size limit, and so does that code together with one diagram type. The limits are in `packages/mermaid/size-budget.json`. This is why `core` contains only what every diagram needs, and why diagram types, layout engines and plugins load when they are first used.
- **Speed.** The test diagrams are rendered and the work is compared with the base branch. The result is posted as a comment on the pull request and updated on each run (for fork pull requests, once the `CI` workflow finishes).

If your change goes over a size limit, or a bench diagram no longer renders, the `Bench gates` job fails and its report shows by how much. The speed comparison does not fail the job: it is a report that a maintainer reads. Reduce the cost of the change. Do not raise a limit in your pull request. If you think the limit is wrong for your case, say so in the pull request and a maintainer will decide.

## Structural checks

[fallow](https://fallow.tools) checks the structure of a change: unused code, import cycles, the package boundaries, duplication and complexity. The `Structural audit` job runs it on every pull request. It looks only at the files your change touches and fails only on findings that your change introduces.

Run it before you push:

```bash
pnpm exec tsx tools/ci/fallow-pr-cli.ts --base origin/develop   # what CI runs: the audit, duplication and complexity
pnpm exec fallow explain <issue-type>                           # what a finding means and how to fix it
```

| Finding | What it means | The fix |
| --- | --- | --- |
| Unused file, export or type | Nothing reachable from a package entry uses it | Delete it. An export that only users of the package need belongs in the package's public entry, `src/index.ts` |
| Unlisted or unused dependency | `package.json` and the imports disagree | Declare what you import and remove what you do not |
| Circular dependency | Modules or packages import each other in a loop | Move the shared part into a module that both can import |
| Boundary violation | An import crosses a package boundary that the rules above forbid | Import through the allowed package, or move the code |
| Complexity | A function is too complex, or complex and poorly tested | Split it, or test it |
| Duplication | The same block of code is in more than one place | Share it. Between diagram packages, that means `packages/shared` |

Fix the finding. A `// fallow-ignore-next-line <issue-type>` comment is only for a false positive, with the reason on the line above it. Do not edit the files in `.fallow-baseline/` or the thresholds in `.fallowrc.json`; ask a maintainer if you believe one is wrong.

## Send the pull request

1. Push your branch to your fork and open a pull request against `develop`.
2. Open it as a **draft** while you are still working on it. A draft tells the maintainers that it is not ready for review.
3. Fill in the template. Link the issue with `Resolves #<issue number>`. If the pull request fixes only part of an issue, write `Part of #<issue number>`, so that merging does not close the issue.
4. If the change alters how any diagram looks, say which diagrams changed and why.
5. When the work is finished and CI is green (optionally after a local [`/review-pr`](#reviewing-a-pr-with-review-pr) self-check), mark the pull request **ready for review**.

## What CI checks

Every pull request runs the following. [Testing](./testing.md) describes each in more detail.

| Check | What it covers |
| --- | --- |
| Lint and static checks | ESLint, Prettier, spelling, unused code, the dependency and licence rules |
| Typecheck and build | Every package compiles and builds |
| Unit tests | Every `*.spec.ts`, including the compatibility tests against v12 |
| Structural audit | The fallow checks described above |
| Bench gates | The size and speed budgets |
| Browser specs | The behaviour of the library in a real browser |
| Visual baseline | Screenshots of the diagrams your change alters, compared with the base branch |

A pull request that changes only documentation runs the lint job and little else.

The visual comparison does not fail the pull request. It produces a set of changed images that a maintainer reviews. Before you mark the pull request ready, open the visual report linked from the checks and make sure your change explains every image in it. An image that changed for a reason you cannot explain is a bug to find, not a difference to accept.

## Review and merge

A maintainer reviews the pull request and may ask for changes. Push further commits to the same branch; do not open a new pull request. To pick up changes from `develop`, merge `develop` into your branch.

The maintainers merge the pull request. Your change is then part of the next release.

## Contributing documentation {#contributing-documentation}

The user documentation is Markdown in [`packages/docs`](../). Edit the file and send a pull request as for code. A documentation change needs no changeset.

The site itself is a VitePress project in the same folder. It is its own pnpm workspace, outside the repository's, and it reads Mermaid from the packages beside it, so install both:

```bash
pnpm install                    # the repository, once
pnpm -C packages/docs install   # the docs site
pnpm -C packages/docs prefetch  # the contributors list and avatars the site imports
pnpm -C packages/docs dev       # the site, with live reload
pnpm -C packages/docs test      # its unit tests
pnpm -C packages/docs typecheck
```

## Questions and security

- Search or ask in [GitHub Discussions](https://github.com/orgs/mermaid-js/discussions), or file a bug/proposal via the [issue templates](https://github.com/mermaid-js/mermaid/issues/new/choose).
- To report a vulnerability, see [Security](./security.md). Do not open a public issue for it.
