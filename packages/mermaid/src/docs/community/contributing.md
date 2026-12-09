---
description: 'The Mermaid contributing guide: set up the development environment, run tests, follow code conventions, and submit pull requests and documentation.'
---

# Mermaid Contributing Guide

You decided to take part in the development? Welcome!

We are trying to make our guidelines for you as explicit and detailed as possible.

```tip
**Contributing to Mermaid v13?** Development for v13 happens on the [`develop`](https://github.com/mermaid-js/mermaid/tree/develop) branch, which includes an updated [v13 Contributing Guide](https://github.com/mermaid-js/mermaid/blob/develop/packages/docs/community/contributing.md), the [v13 Agent Guide (`AGENTS.md`)](https://github.com/mermaid-js/mermaid/blob/develop/AGENTS.md), and built-in [AI Agent Skills for Mermaid v13](#ai-agent-skills-for-mermaid-v13) — including [`review-pr`](https://github.com/mermaid-js/mermaid/blob/develop/.agents/skills/review-pr/SKILL.md) and [`migrate-pr-v13`](https://github.com/mermaid-js/mermaid/blob/develop/.agents/skills/migrate-pr-v13/SKILL.md).
```

## Initial Setup

Initial setup consists of 3 main steps:

```mermaid-nocode
flowchart LR
  source --> requirements --> setup

  source[Get the Source Code]
  requirements[Install the Requirements]
  setup[Install Packages]
```

### Get the Source Code

In GitHub, you first [**fork a mermaid repository**](https://github.com/mermaid-js/mermaid/fork) when you are going to make changes and submit pull requests.

Then you **clone** a copy to your local development machine (e.g. where you code) to make a copy with all the files to work with.

```tip
[Here is a GitHub document that gives an overview of the process](https://docs.github.com/en/get-started/quickstart/fork-a-repo).
```

```bash
git clone git@github.com/your-fork/mermaid
```

Once you have cloned the repository onto your development machine, change into the `mermaid` project folder (the top level directory of the mermaid project repository)

```bash
cd mermaid
```

### Install Requirements

We support **development within Docker** environment along with **host setup**. You may choose it up to your preferences.

**Host**

These are the tools we use for working with the code and documentation:

- [Node.js](https://nodejs.org/en/).
- [pnpm](https://pnpm.io/) package manager.

The following commands must be sufficient enough to start with:

```bash
curl -fsSL https://get.pnpm.io/install.sh | sh -
pnpm env use --global 20
```

You may also need to reload `.shrc` or `.bashrc` afterwards.

**Docker**

[Install Docker](https://docs.docker.com/engine/install/). And that is pretty much all you need.

Optionally, to run GUI (Cypress) within Docker you will also need an X11 server installed.
You might already have it installed, so check this by running:

```bash
echo $DISPLAY
```

If the `$DISPLAY` variable is not empty, then an X11 server is running. Otherwise you may need to install one.

### Install Packages

**Host**

Install packages:

```bash
pnpm install
```

**Docker**

For development using Docker there is a self-documented `run` bash script, which provides convenient aliases for `docker compose` commands.

Make sure that `./run` script is executable:

```bash
chmod +x run
```

```tip
To get detailed help simply type `./run` or `./run help`.

It also has short _Development quick start guide_ embedded.
```

Then install packages:

```bash
./run pnpm install
```

### Verify Everything Works

This step is optional, but it helps to make sure that everything in development branch was OK before you started making any changes.

You can run the `test` script to verify that pnpm is working _and_ that the repository has been cloned correctly:

**Host**

```bash
pnpm test
```

**Docker**

```bash
./run pnpm test
```

The `test` script and others are in the top-level `package.json` file.

All tests should run successfully without any errors or failures.

```note
You might see _lint_ or _formatting_ warnings. Those are ok during this step.
```

## Workflow

Contributing process is very simple and straightforward:

```mermaid-nocode
  flowchart LR

  branch --> changes --> submit
  branch[Checkout a New Branch]
  changes[Make Changes]
  submit[Submit a PR]
```

Mermaid uses a [Git Flow](https://guides.github.com/introduction/flow/)–inspired approach to branching.

Development is done in the `develop` branch.

```mermaid-nocode
---
config:
  gitGraph:
    mainBranchName: develop
---
gitGraph LR:
  commit
  commit
  branch "docs/2910_update-guidelines" order: 1
  commit
  commit
  commit
  checkout develop
  merge "docs/2910_update-guidelines"
  commit
```

To prepare a new version for release the maintainers create a `release/vX.X.X` branch from `develop` for testing. Once the release happens we add a tag to the `release` branch and merge it with `master`. The live product and on-line documentation are what is in the `master` branch.

## AI Agent Skills for Mermaid v13

Mermaid v13 is now developed on the [`develop`](https://github.com/mermaid-js/mermaid/tree/develop) branch (see [Try the Mermaid v13 beta](../intro/v13-alpha.md) and the [v13 Contributing Guide](https://github.com/mermaid-js/mermaid/blob/develop/packages/docs/community/contributing.md)). To help contributors and maintainers work within v13's package layout and architecture rules, `develop` ships an agent guide and a set of reusable AI agent skills.

- **Agent guide:** [`AGENTS.md`](https://github.com/mermaid-js/mermaid/blob/develop/AGENTS.md) (referenced by [`CLAUDE.md`](https://github.com/mermaid-js/mermaid/blob/develop/CLAUDE.md)) documents v13's repository layout, ESLint and architectural rules, test commands, visual fixture workflow, and pull request conventions.
- **Cross-agent discovery:** Shared skills follow the open [Agent Skills](https://agentskills.io) format under [`.agents/skills/`](https://github.com/mermaid-js/mermaid/tree/develop/.agents/skills) so tools such as Codex, Gemini CLI, Cursor, and GitHub Copilot discover them automatically.
- **Claude Code discovery:** [`.claude/skills/`](https://github.com/mermaid-js/mermaid/tree/develop/.claude/skills) exposes the shared skills via pointers to `.agents/skills/` (keeping a single source of truth) alongside Claude Code-specific workflow skills.
- **Manual or other-agent use:** You can point any coding agent directly at a skill's `SKILL.md` file, or read the skill instructions and bundled reference docs yourself.

### Available v13 Skills

| Skill                  | Location on `develop`                                                                                                                                                                                                                                                                       | What it does                                                                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`review-pr`**        | [`.agents/skills/review-pr/SKILL.md`](https://github.com/mermaid-js/mermaid/blob/develop/.agents/skills/review-pr/SKILL.md)<br />Pointer: [`.claude/skills/review-pr/SKILL.md`](https://github.com/mermaid-js/mermaid/blob/develop/.claude/skills/review-pr/SKILL.md)                       | Reviews a v13 pull request targeting `develop`, or self-checks your current branch before you mark a PR ready, against repository rules, the linked issue, and runtime correctness.           |
| **`migrate-pr-v13`**   | [`.agents/skills/migrate-pr-v13/SKILL.md`](https://github.com/mermaid-js/mermaid/blob/develop/.agents/skills/migrate-pr-v13/SKILL.md)<br />Pointer: [`.claude/skills/migrate-pr-v13/SKILL.md`](https://github.com/mermaid-js/mermaid/blob/develop/.claude/skills/migrate-pr-v13/SKILL.md)   | Evaluates an open v12 pull request or branch against v13 and either prepares a close/supersede verdict or ports the change onto v13's package and plugin architecture.                        |
| **`port-diagram-v13`** | [`.claude/skills/port-diagram-v13/SKILL.md`](https://github.com/mermaid-js/mermaid/blob/develop/.claude/skills/port-diagram-v13/SKILL.md)<br />Guide: [`v13/docs/agents/port-diagram/README.md`](https://github.com/mermaid-js/mermaid/blob/develop/v13/docs/agents/port-diagram/README.md) | Recipe for porting a v12 diagram type into a v13 `packages/diagram-<type>` package: ticket breakdown, tokenizer-first parser, v12 oracle parity, renderer, language support, and integration. |
| **`release-beta`**     | [`.claude/skills/release-beta/SKILL.md`](https://github.com/mermaid-js/mermaid/blob/develop/.claude/skills/release-beta/SKILL.md)<br />Guide: [`v13/docs/RELEASING.md`](https://github.com/mermaid-js/mermaid/blob/develop/v13/docs/RELEASING.md)                                           | Maintainer workflow for running preflight checks, versioning v13 beta packages with Changesets, rehearsing on a local registry, and publishing/tagging releases to npm.                       |
| **`pr-perf-review`**   | [`.claude/skills/pr-perf-review/SKILL.md`](https://github.com/mermaid-js/mermaid/blob/develop/.claude/skills/pr-perf-review/SKILL.md)                                                                                                                                                       | Maintainer workflow (for the `builder` host) that measures how merging a v13 pull request affects flowchart render speed, output, and bundle size using the short screening profile.          |

### Reviewing a PR with `review-pr`

The [`review-pr`](https://github.com/mermaid-js/mermaid/blob/develop/.agents/skills/review-pr/SKILL.md) skill (also available in Claude Code via [`.claude/skills/review-pr/SKILL.md`](https://github.com/mermaid-js/mermaid/blob/develop/.claude/skills/review-pr/SKILL.md)) complements CI, automated bots, and the structural audit by focusing on what automated checks cannot see: architectural decisions that need maintainer sign-off, rules enforced only by convention, whether the implementation matches its linked issue, and how the code behaves when run.

- **Self-check before marking a PR ready:** invoke `/review-pr` with no arguments to review your current branch against `origin/develop`.
- **Review an open PR locally:** invoke `/review-pr <pr-number-or-url>` to generate a structured verdict and findings without posting to GitHub.
- **Post a review comment:** add `post` (`/review-pr <pr-number-or-url> post`) when you want the skill to submit its findings as a GitHub `COMMENT` review.

`review-pr` is report-only — it never edits code, pushes commits, merges PRs, or approves visual diffs. You can also browse its bundled [review checklists](https://github.com/mermaid-js/mermaid/blob/develop/.agents/skills/review-pr/references/checklists.md) and [past findings](https://github.com/mermaid-js/mermaid/blob/develop/.agents/skills/review-pr/references/past-findings.md) directly.

### Migrating a v12 PR with `migrate-pr-v13`

If you have an open pull request or branch written against Mermaid v12, **do not** `git rebase`, `git merge`, or `git cherry-pick` it directly onto v13 `develop`. In v13, diagram types live in separate `packages/diagram-*` packages, parsers are hand-written instead of Jison or Langium, rendering is DOM-free through `SvgWriter`, and optional features live in `packages/plugin-*` and `packages/layout-*`.

The [`migrate-pr-v13`](https://github.com/mermaid-js/mermaid/blob/develop/.agents/skills/migrate-pr-v13/SKILL.md) skill (Claude Code pointer at [`.claude/skills/migrate-pr-v13/SKILL.md`](https://github.com/mermaid-js/mermaid/blob/develop/.claude/skills/migrate-pr-v13/SKILL.md)) walks through the migration workflow:

1. **Evaluate before coding:** reproduce the issue or check the intended behavior on current v13 `develop`, and prepare a clear close/supersede verdict if v13 already fixes it or the v12 path no longer applies.
2. **Port cleanly onto v13:** map the v12 files to their v13 packages, write a failing unit spec first, adapt the implementation to v13's pipeline, check visual fixtures, add any required changeset, and run the v13 verification gates.

The skill also bundles a [v12 → v13 file map](https://github.com/mermaid-js/mermaid/blob/develop/.agents/skills/migrate-pr-v13/references/file-map.md) and [adaptation patterns](https://github.com/mermaid-js/mermaid/blob/develop/.agents/skills/migrate-pr-v13/references/adaptation-patterns.md) that are useful even when migrating a PR manually.

## Checkout a New Branch

```tip
All new work should be based on the `develop` branch.
```

Make sure you have the most up-to-date version of the `develop` branch.

Check out the `develop` branch, then `fetch` or `pull` to update it:

```bash
git checkout develop
git fetch # or `git pull`
```

Create a new branch for your work:

```bash
git checkout -b docs/2910_update-contributing-guidelines
```

We use the following naming convention for branches:

```txt
[feature | bug | chore | docs]/[issue number]_[short-description]
```

You can always check current [configuration of labelling and branch prefixes](https://github.com/mermaid-js/mermaid/blob/develop/.github/pr-labeler.yml)

- The first part is the **type** of change: a `feature`, `bug`, `chore`, `docs`
- followed by a **slash** (`/`),which helps to group like types together in many git tools
- followed by the **issue number**, e.g. `2910`
- followed by an **underscore** (`_`)
- followed by a **short description** with dashes (`-`) or underscores (`_`) instead of spaces

```mermaid-nocode
flowchart LR
  feature --> slash
  bug --> slash
  chore --> slash
  docs --> slash
  slash --> 2945 --> underscore
  slash --> 1123 --> underscore
  underscore --> short_description_1
  underscore --> short_description_2

  underscore["_"]
  slash["/"]

  short_description_1["state-diagram-new-arrow-florbs"]
  short_description_2["fix_random_ugly_red_text"]
```

If your work is specific to a single diagram type, it is a good idea to put the diagram type at the start of the description. This will help us keep release notes organized by a diagram type.

```note
A new feature described in issue 2945 that adds a new arrow type called 'florbs' to state diagrams

`feature/2945_state-diagram-new-arrow-florbs`
```

```tip
A bug described in issue 1123 that causes random ugly red text in multiple diagram types

`bug/1123_fix_random_ugly_red_text`
```

## Contributing Code

Code is the heart of every software project. We strive to make it better. Who if not us?

### Where is the Code Located?

The core of Mermaid is located under `packages/mermaid/src`.

### Building Mermaid Locally

**Host**

```bash
pnpm run build
```

**Docker**

```bash
./run build
```

This will build the Mermaid library and the documentation site.

### Running Mermaid Locally

**Host**

```bash
pnpm run dev
```

**Docker**

```bash
./run dev
```

After starting the dev server open <http://localhost:9000> in your browser.

Now you are ready to make your changes!

Note: By default, the Mermaid service will run on port 9000. To use a different port, change the environment variable `MERMAID_PORT` in the file `.env`. You should only need to do this if you are using port 9000 to run other projects.

### Make Changes

Have a look at <http://localhost:9000>. There is a list of demos that can be used to see and test your changes.

If you need a specific diagram, you can duplicate the `example.html` file in `/demos/dev` and add your own mermaid code to your copy.

That will be served at <http://localhost:9000/dev/your-file-name.html>.
After making code changes, the dev server will rebuild the mermaid library and automatically reload the page.

Edit files in `packages/mermaid/src` as required.

### Write Tests

Tests ensure that each function, module, or part of code does what it says it will do. This is critically important when other changes are made to ensure that existing code is not broken (no regression).

Just as important, the tests act as _specifications:_ they specify what the code does (or should do).
Whenever someone is new to a section of code, they should be able to read the tests to get a thorough understanding of what it does and why.

If you are fixing a bug, you should add tests to ensure that your code has actually fixed the bug, to specify/describe what the code is doing, and to ensure the bug doesn't happen again.
(If there had been a test for the situation, the bug never would have happened in the first place.)
You may need to change existing tests if they were inaccurate.

If you are adding a feature, you will definitely need to add tests. Depending on the size of your feature, you may need to add integration tests.

#### Unit Tests

Unit tests are tests that test a single function or module. They are the easiest to write and the fastest to run.

Unit tests are mandatory for all code except the layout tests. (The layouts are tested with integration tests.)

We use [Vitest](https://vitest.dev) to run unit tests.

**Host**

You can use the following command to run the unit tests:

```sh
pnpm test
```

When writing new tests, it's easier to have the tests automatically run as you make changes. You can do this by running the following command:

```sh
pnpm test:watch
```

**Docker**

When using Docker prepend your command with `./run`:

```sh
./run pnpm test
```

##### Testing the DOM

One can use `jsdomIt` to test any part of Mermaid that interacts with the DOM, as long as it is not related to the layout.

The function `jsdomIt` ([developed in utils.ts](https://github.com/mermaid-js/mermaid/blob/develop/packages/mermaid/src/tests/util.ts)) overrides `it` from `vitest`, and creates a pseudo-browser environment that works almost like the real deal for the duration of the test. It uses JSDOM to create a DOM, and adds objects `window` and `document` to `global` to mock the browser environment.

> [!NOTE]
> The layout cannot work in `jsdomIt` tests because JSDOM has no rendering engine, hence the pseudo-browser environment.

Example :

```typescript
import { ensureNodeFromSelector, jsdomIt } from './tests/util.js';

jsdomIt('should add element "thing" in the SVG', ({ svg }) => {
  // Code in this block runs in a pseudo-browser environment
  addThing(svg); // The svg item is the D3 selection of the SVG node
  const svgNode = ensureNodeFromSelector('svg'); // Retrieve the DOM node using the DOM API
  expect(svgNode.querySelector('thing')).not.toBeNull(); // Test the structure of the SVG
});
```

They can be used to test any method that interacts with the DOM, including for testing renderers. For renderers, additional integration testing is necessary to test the layout though.

#### Integration / End-to-End (E2E) Tests

These test the rendering and visual appearance of the diagrams.

This ensures that the rendering of that feature in the E2E will be reviewed in the release process going forward. Less chance that it breaks!

To start working with the E2E tests:

**Host**

- Run `pnpm dev` to start the dev server
- Start **Cypress** by running `pnpm cypress:open`

**Docker**

- Enable local connections for x11 server `xhost +local:`
- Run `./run pnpm dev` to start the dev server
- Start **Cypress** by running `./run pnpm cypress:open --project .`

The rendering tests are very straightforward to create. There is a function `imgSnapshotTest`, which takes a diagram in text form and the mermaid options, and it renders that diagram in Cypress.

When running in CI it will take a snapshot of the rendered diagram and compare it with the snapshot from last build and flag it for review if it differs. When the changes in PR only apply to specific diagrams, only the rendering tests for those diagrams will be run in CI. If a change is not related to a specific diagram, the full test-suite will be run.

This is what a rendering test looks like:

```js
it('should render forks and joins', () => {
  imgSnapshotTest(
    `
    stateDiagram
    state fork_state &lt;&lt;fork&gt;&gt;
      [*] --> fork_state
      fork_state --> State2
      fork_state --> State3

      state join_state &lt;&lt;join&gt;&gt;
      State2 --> join_state
      State3 --> join_state
      join_state --> State4
      State4 --> [*]
    `,
    { logLevel: 0 }
  );
});
```

<!-- **_[TODO - running the tests against what is expected in development. ]_** -->
<!-- **_[TODO - how to generate new screenshots]_** -->

### Update Documentation

```tip
Our documentation is managed in `packages/mermaid/src/docs`. Details on how to edit is in the [documentation section](#contributing-documentation)
```

If the users have no way to know that things have changed, then you haven't really _fixed_ anything for the users; you've just added to making Mermaid feel broken.
Likewise, if users don't know that there is a new feature that you've implemented, it will forever remain unknown and unused.

The documentation has to be updated for users to know that things have been changed and added!
If you are adding a new feature, add `(v<MERMAID_RELEASE_VERSION>+)` in the title or description. It will be replaced automatically with the current version number when the release happens.

eg: `# Feature Name (v<MERMAID_RELEASE_VERSION>+)`

We know it can sometimes be hard to code _and_ write user documentation.

Create another issue specifically for the documentation.
You will need to help with the PR, but definitely ask for help if you feel stuck.
When it feels hard to write stuff out, explaining it to someone and having that person ask you clarifying questions can often be 80% of the work!

When in doubt, write up and submit what you can. It can be clarified and refined later. (With documentation, something is better than nothing!)

## Contributing Documentation

If it is not in the documentation, it's like it never happened. Wouldn't that be sad? With all the effort that was put into the feature?

### Where is the Documentation Located?

```warning
DO NOT CHANGE FILES IN `/docs`

The `docs` folder will be automatically generated when committing to `packages/mermaid/src/docs` and **should not** be edited manually.
```

Documentation is located in the [`packages/mermaid/src/docs`](https://github.com/mermaid-js/mermaid/tree/develop/packages/mermaid/src/docs) folder. Just pick the right section and start typing.

The contents of [mermaid.js.org](https://mermaid.js.org/) are based on the docs from the `master` branch. Updates committed to the `master` branch are reflected in the [Mermaid Docs](https://mermaid.js.org/) once published.

```mermaid
flowchart LR
  classDef default fill:#fff,color:black,stroke:black

  source["Edit /packages/mermaid/src/docs"] -- automatic processing--> published["View /docs which will be published on Official Website"]
```

### Running the Documentation Website Locally

**[The mermaid documentation site](https://mermaid.js.org/) is powered by [Vitepress](https://vitepress.vuejs.org/).**

Start development server for the documentation site

**Host**

```bash
pnpm --filter mermaid run docs:dev
```

or

```bash
cd packages/mermaid
pnpm docs:dev
```

**Docker**

```bash
./run docs:dev
```

Open [http://localhost:3333/](http://localhost:3333/) in your browser.

### Formatting

The documentation is written in Markdown. To get acquainted with its syntax [see the GitHub Markdown help page](https://help.github.com/en/github/writing-on-github/basic-writing-and-formatting-syntax).

You can use `note`, `tip`, `warning` and `danger` in triple backticks to add a note, tip, warning or danger box.

```danger
Do not use vitepress specific markdown syntax `::: warning` as it will not be processed correctly.
```

Here are a few examples:

````markdown
```note
This is a note
```

```tip
This is a tip
```

```warning
This is a warning
```

```danger
This is a danger alert
```
````

```note
This is a note
```

```tip
This is a tip
```

```warning
This is a warning
```

```danger
This is a danger alert
```

### Navigation

If you want to propose changes to how the documentation is _organized_, such as adding a new section or re-arranging or renaming a section, you must update the **sidebar navigation**, which is defined in [the vitepress config](https://github.com/mermaid-js/mermaid/blob/develop/packages/mermaid/src/docs/.vitepress/config.ts). The same goes for **topbar**.

### Build Docs

The content of `/docs` folder is built with GitHub Actions.

```warning
So as to allow automatic compilation of documentation pages you have to enable GitHub Actions on your fork first
```

## Submit your pull request

````note
Do not forget to push your changes

```bash
git push -u origin docs/2910_update-guidelines
```
````

We make all changes via Pull Requests (PRs). Open a new one.

Right now we are not following any strict rules about naming PRs. Give it a representative title and short description. There is also a [pull request template](https://github.com/mermaid-js/mermaid/blob/develop/.github/pull_request_template.md) which will help you with it.

In case in its description contains a [magic comment](https://docs.github.com/en/issues/tracking-your-work-with-issues/linking-a-pull-request-to-an-issue) your PR will be automatically attached to the issue:

```markdown
Resolves #<your issue ID here>
```

## Congratulations

You have successfully submitted your improvements! What is next?

- PRs will be reviewed by active maintainers, who will provide feedback and request changes as needed.
- The maintainers will request a review from _knsv_, if necessary.
- Once the PR is approved, the maintainers will merge the PR into the `develop` branch.
- When a release is ready, the `release/x.x.x` branch will be created, extensively tested and knsv will be in charge of the release process.

Thanks for you help!

<!--- cspell:ignore florbs --->
