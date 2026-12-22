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

- **A bug fix** needs no permission. If there is an issue for the bug, say in the issue that you are working on it. If there is none, open one or describe the bug in the pull request. [Issues, labels and discussions](./issues-and-labels.md) explains what our labels mean and how to find an open bug that nobody has taken.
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

Name your branch after the kind of change and the issue, using `feat/`, `fix/`, `docs/`, `chore/` or `test/` as the prefix. Base it on `develop` for Mermaid v13 work, or on upstream's `release/12.4.2` for a v12 bug fix (run one of the two alternatives below):

For Mermaid v13 (`develop`):

```bash
git switch -c fix/1234_arrowhead-on-dotted-edge develop
```

For a v12 bug fix, fetch the release branch directly from `mermaid-js/mermaid` and immediately create your branch from `FETCH_HEAD`:

```bash
git fetch https://github.com/mermaid-js/mermaid.git refs/heads/release/12.4.2
git switch -c fix/1234_arrowhead-on-dotted-edge FETCH_HEAD
```

## Migrating an open pull request from v12

If you have an open pull request or branch that was written against Mermaid v12 (before the v13 package layout landed on `develop`), do not rebase or merge it directly. Files moved into separate packages, parsers are hand-written instead of Jison or Langium, rendering runs without a DOM through `SvgWriter`, and optional features live in `packages/plugin-*` and `packages/layout-*`.

1. **Check whether the change still applies on v13.** Reproduce the bug or check the behaviour against the current `develop` branch first. If v13 already fixes it, or if the v12 code path no longer exists by design (see `v13/docs/MIGRATION.md`), close the pull request with a short note explaining why.
2. **Port onto a fresh branch if it is still valid.** Create a clean branch from `develop`, map the v12 files to their v13 packages, write a failing unit spec first, and adapt the change to the v13 pipeline and rules below.

The repository ships a cross-agent skill, [`migrate-pr-v13`](../../../.agents/skills/migrate-pr-v13/SKILL.md), that walks through both steps — evaluating validity on v13, mapping files and specs, adapting to the plugin architecture, and running the v13 checks. It follows the open [Agent Skills](https://agentskills.io) format and works across coding agents:

- **Codex, Gemini CLI, Cursor, Copilot, and other Agent Skills tools** discover it automatically at [`.agents/skills/migrate-pr-v13/SKILL.md`](../../../.agents/skills/migrate-pr-v13/SKILL.md).
- **Claude Code** discovers it automatically via the pointer at [`.claude/skills/migrate-pr-v13/SKILL.md`](../../../.claude/skills/migrate-pr-v13/SKILL.md).
- **Any other agent or manual migration:** point the agent at `.agents/skills/migrate-pr-v13/SKILL.md` with your PR number or branch, or read its bundled [v12 → v13 file map](../../../.agents/skills/migrate-pr-v13/references/file-map.md) and [adaptation patterns](../../../.agents/skills/migrate-pr-v13/references/adaptation-patterns.md) directly.

## Rules the code must keep

Most of these are enforced by ESLint or by a check in CI. Each one protects a property of the library that users depend on.

| Rule | Reason |
| --- | --- |
| `core` imports no other package. `shared` imports only `core`. A `diagram-<type>` package imports only `core` and `shared`, and never another diagram package. `mermaid-base` imports only `core` and `shared`; `mermaid` imports `mermaid-base`, `core` and `diagram-*`; `mermaid-max` imports `mermaid`, `mermaid-base`, `plugin-*` and `layout-*`. | Each diagram type loads on its own. An import between two types would make a page that renders one download both. |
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

Ask in the issue before you add a runtime dependency to a published package. `core`, `shared`, `diagram-*`, `mermaid` and `mermaid-base` have no third-party runtime dependencies; optional and tooling packages (`layout-elk`, `plugin-hand-drawn`, `plugin-html-labels`, `language-server`) declare approved ones, and `pnpm check:deps` enforces what is allowed.

## Write tests

A change in behaviour comes with a test that fails without it. Tests are `*.spec.ts` files beside the source and run in plain Node. Test through the public API, `createMermaid().render()`, unless the area has a narrower entry point of its own.

A change in rendered output must be visible in a diagram under `e2e/diagrams/<type>/`. Often an existing one already shows it. [Testing](./testing.md) explains how to find out, and when to add a new one.

## Run the checks

These commands apply to Mermaid v13 work on `develop`.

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

If your change goes over a size limit or breaks a bench corpus diagram, the `Bench gates` job fails and its report shows by how much (the speed comparison is report-only). Reduce the cost of the change. Do not raise a limit in your pull request. If you think the limit is wrong for your case, say so in the pull request and a maintainer will decide.

## Structural checks

These commands apply to Mermaid v13 work on `develop`.

[fallow](https://fallow.tools) checks the structure of a change: unused code, import cycles, the package boundaries, duplication and complexity. The `Structural audit` job runs it on every pull request. It looks only at the files your change touches and fails only on findings that your change introduces.

Run it before you push:

```bash
pnpm exec tsx tools/ci/fallow-pr-cli.ts --base origin/develop   # what CI runs
pnpm exec fallow explain <issue-type>                          # what a finding means and how to fix it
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

1. Push your branch to your fork and open a pull request against `develop` for Mermaid v13 work, or against `release/12.4.2` for a v12 bug fix (v12 changes intended for v13 must be ported onto `develop` first, as described above).
2. Open it as a **draft** while you are still working on it. A draft tells the maintainers that it is not ready for review.
3. Fill in the template. Link the issue with `Resolves #<issue number>`. If the pull request fixes only part of an issue, write `Part of #<issue number>`, so that merging does not close the issue.
4. If the change alters how any diagram looks, say which diagrams changed and why.
5. When the work is finished and CI is green, mark the pull request **ready for review**.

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

A maintainer reviews the pull request and may ask for changes. Push further commits to the same branch. Do not open a new pull request. To update your working branch for v13, merge `develop` into it. For a v12 fix, repeat the upstream fetch from [Create a branch](#contributing-code), then immediately run `git merge FETCH_HEAD` on your working branch.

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

- Ask a question, or file a bug or a proposal, with the [issue forms](https://github.com/mermaid-js/mermaid/issues/new/choose). Ideas that aren't ready to be an issue go in [GitHub Discussions](https://github.com/mermaid-js/mermaid/discussions). [Issues, labels and discussions](./issues-and-labels.md) says which one to pick.
- To report a vulnerability, see [Security](./security.md). Do not open a public issue for it.
