# Testing

This page lists the kinds of test in the repository, says which one a change needs, and gives the commands that run only the tests your change can affect.

Run the scoped commands while you work. The full unit suite and the browser tests run in CI on every pull request, so you do not need to run them all before each push.

## The kinds of test

| Kind | What it checks | Where the files are | Runs in |
| --- | --- | --- | --- |
| Unit specs | One module or one package: a parser, a layout, a renderer, a helper | `*.spec.ts` beside the source, in `packages/*/src/` and `tools/` | vitest, in plain Node with no DOM |
| Conformance tests | That a diagram type reads and draws a source the way Mermaid 12 did, and properties every render must have | [`packages/conformance`](../../conformance) | vitest, in plain Node |
| Fixture corpus | Nothing by itself. It is the set of diagram sources that the conformance tests, the visual tests and the dev explorer all read | [`e2e/diagrams/<type>/<tier>/*.mmd`](../../../e2e/diagrams) | Read by the other kinds |
| Visual tests | That a fixture still looks the same | [`e2e/rendering/mmd-snapshots.spec.ts`](../../../e2e/rendering/mmd-snapshots.spec.ts), one screenshot per fixture | Playwright in Chromium; Argos compares the images |
| Browser and DOM specs | Behaviour that needs a real browser: text measuring, themes as CSS, the dev explorer, editor integrations, bundles built by other tools, `run()` and `mount()` | [`e2e/browser`](../../../e2e/browser), [`e2e/dev`](../../../e2e/dev), [`e2e/language`](../../../e2e/language), [`e2e/platform`](../../../e2e/platform), [`e2e/dom`](../../../e2e/dom) | Playwright |
| Size and speed gates | That the code a page loads has not grown past its limit, and that rendering has not become slower | [`packages/bench`](../../bench) | vitest for the core size, a bench run in CI for the rest |

## Rules for every test

- **Test through the public API.** A test of what a diagram draws calls `createMermaid().render()` or `renderSync()` and reads the result. Test an inner function directly only where the area has its own seam, for example a lexer compared token by token, or a layout checked for overlaps.
- **Tests run without a DOM.** The core, the shared code and the diagram packages use no browser global, and vitest runs them in plain Node. Nothing installs a DOM shim. A test that needs a browser is a Playwright spec under `e2e/`.
- **Diagram sources go in `.mmd` fixtures.** Do not keep a list of diagram strings inside a spec. Put each source in a `.mmd` file under `e2e/diagrams/<type>/` and read it from the spec. A short source that one test case needs inline is fine.
- **Do not use a picture to test a number.** A position, a size, an attribute, a class name or a warning is asserted in a unit spec. A screenshot is for how a diagram looks as a whole.
- **Timing tests assert ratios, never absolute times.** A test may check that a parser takes about ten times longer for ten times the input. It may not check that a render takes less than some number of milliseconds, because machines differ.
- **Do not commit `.only`.** ESLint rejects it.
- **Do not loosen a check to make a change pass.** If a size limit, a speed check or a lint rule fails, report it in the pull request.

## Unit specs

A unit spec sits beside the file it tests and has the same name with `.spec.ts`. Vitest finds every `packages/*/src/**/*.spec.ts` and `tools/**/*.spec.ts` from the one config file at the root, [`vitest.config.ts`](../../../vitest.config.ts). Packages are tested from their TypeScript source, so no build is needed first.

A diagram package may import only the core and the shared package. It cannot import `mermaid`, so its own specs test its parser, layout and renderer through the package's own entry points. Specs that render a diagram type through `createMermaid()` are in [`packages/mermaid/src`](../../mermaid/src) and in `packages/conformance`.

Run the specs of what you changed by giving vitest a path. The path is a filter: it runs every spec file whose path contains it.

```bash
pnpm vitest run packages/diagram-pie                     # one package
pnpm vitest run packages/diagram-pie/src/parser          # one folder
pnpm vitest run packages/core/src/svg/writer.spec.ts     # one file
pnpm vitest packages/diagram-pie                         # watch mode
```

Then check types and lint for the same package:

```bash
pnpm --filter @mermaid-js/diagram-pie typecheck
pnpm eslint --quiet packages/diagram-pie
pnpm prettier --check <files>      # for files ESLint does not cover, such as Markdown
```

`pnpm test` runs every unit spec. `pnpm check` runs the static checks and then every unit spec. Use them before a push that changes code many packages share.

Write a new unit spec when you add a function, fix a bug, or change a number that a diagram is drawn with. A bug fix starts with a spec that fails without the fix.

Two groups of specs are timed and run apart from the rest: files named `*stress*.spec.ts` or `*-linear.spec.ts`, and the `language-budget*.spec.ts` files in `packages/bench`. They compare two measured times as a ratio. Give a new timing spec one of those names so that it runs in the same group.

## Conformance tests

`packages/conformance` holds the tests that compare the current code with Mermaid 12. Each diagram type has a folder, `packages/conformance/src/<type>/`, and some types have more spec files beside the folders, such as `flowchart-layout.spec.ts`.

The tests do not run Mermaid 12. Its answers for each source were recorded once and are stored in `packages/conformance/captured/v12/<type>.jsonl`. A spec reads the recorded answer and compares it with what the current code gives for the same source. The sources are the fixture corpus plus the case lists in `packages/conformance/corpus/`.

For each source, the two sides can disagree in three ways: the current code accepts a source Mermaid 12 rejected, it rejects a source Mermaid 12 accepted, or both accept it and the resulting models differ. Any disagreement fails the test unless it is recorded.

A **recorded intentional difference** is an entry in `packages/conformance/divergences/<type>.json`. Each entry names the source (`id`), a hash of its text (`inputHash`), the kind of difference (`accept`, `reject` or `model`), the reason, an owner and a date. The tests fail in both directions: on a difference that is not listed, and on a listed difference that no longer occurs. The list therefore always matches what the code does. Add an entry only when the change in behaviour is intended and the reason can be stated in one sentence. Say in the pull request why the entry was added.

Run the conformance tests of one type with a path filter:

```bash
pnpm vitest run packages/conformance/src/pie
pnpm --filter @mermaid-js/conformance typecheck
pnpm eslint --quiet packages/conformance/src/pie
```

The filter matches any spec path that contains it, so `packages/conformance/src/pie` also runs spec files beside the folder whose names start with `pie`. The folder is named after the diagram type and is not always lower case (`treeView`).

If a spec reports that a recording is out of date, for example after you add or change a fixture, record the type again and commit the changed lines:

```bash
pnpm --filter @mermaid-js/conformance capture:v12 pie
```

Say in the pull request why the recorded lines changed.

A change needs a new conformance test when it changes how a diagram type reads its syntax, or when it changes output that Mermaid 12 also produced. Most of the time the new test is a new fixture or a new case, not a new spec file.

One spec pins how the YAML in fixtures is read: `packages/conformance/src/yaml-tree.spec.ts`. It fails when a pinned fixture's front matter or `@{ … }` data is read differently, or when a pinned fixture is removed. A new fixture passes and is listed in the output. Only this command rewrites the pins:

```bash
pnpm vitest run packages/conformance/src/yaml-tree.spec.ts -u
```

## The fixture corpus

A fixture is one diagram in a `.mmd` file under `e2e/diagrams/<type>/<tier>/`. Nothing lists the fixtures. The tests find them by walking the folders, so adding a file is all it takes to add one.

A fixture may start with YAML front matter. Besides Mermaid's own keys (`config`, `title`), the test tooling reads `description`, a sentence that says what the fixture shows, and `tags`.

```
---
description: Notched rectangle with an edge in and out
---
flowchart LR
  a[In] --> s@{ shape: notch-rect, label: "Notched Rectangle" } --> b[Out]
```

The tier is the folder below the type. It decides when the fixture is photographed:

| Tier | Photographed |
| --- | --- |
| `pr-check` | On a pull request, when the pull request changes how the fixture renders. On every push to the base branch. Every night. |
| `baseline` | The same as `pr-check`. |
| `nightly-check` | Only by the nightly build. |
| `visual-check` | Only by the nightly build. |

The unit tests do not look at the tier. The conformance tests read every fixture of a type in every tier.

Two fixtures whose paths flatten to the same screenshot name, such as `a/b-c.mmd` and `a/b/c.mmd`, fail when the tests are registered. Rename one.

## Visual tests

`e2e/rendering/mmd-snapshots.spec.ts` renders each fixture in Chromium and takes a screenshot of the diagram. In CI the screenshots are uploaded to Argos, a service that compares each image with the one from the base branch and shows the differences on the pull request.

On a pull request, CI does not photograph every fixture. It first renders all fixtures to SVG in Node, once with your change and once without it, and compares a hash of each SVG. Only the fixtures in the `pr-check` and `baseline` tiers whose SVG differs are photographed. Changed fixtures in the other two tiers are listed in the job summary and photographed by the nightly build. All fixtures of the two tiers are photographed when a pull request changes the page that hosts the diagrams, the screenshot code, the Playwright config, the DOM adapter or `package.json`, and when the pull request has the label `ci: visual full`.

### Does my change need a new fixture?

Every fixture costs time on every later run, and there are several thousand. Most changes are already shown by an existing fixture. Follow these steps in order.

1. Find the fixtures your change already affects. Hash all fixtures before the change and after it, then compare the two files. One run takes about ten seconds. The command runs inside `packages/dev`, so give it absolute paths.

   ```bash
   h=/tmp/visual-hashes && mkdir -p "$h"
   pnpm --silent --filter @mermaid-js/dev visual:hashes "$h/before.json"   # before the change, or with it reverted
   pnpm --silent --filter @mermaid-js/dev visual:hashes "$h/after.json"    # with the change
   jq -rs '.[0] as $a | .[1] | to_entries[] | select($a[.key] != .value) | .key' "$h/before.json" "$h/after.json"
   ```

   The last command prints the path of every fixture whose SVG changed. If the list contains fixtures that show what you changed, the change is covered. Do not add a fixture. Read the whole list: a change in shared code can reach diagram types you did not expect.

2. If no fixture changed, extend one before you add one. Search the type's folders for a fixture on the same subject, for example `rg -l 'subgraph' e2e/diagrams/flowchart`. If the new case fits there and the image stays readable, add it to that file.

3. Only then add a file. Put it beside the fixtures on the same subject. Do not put it in `pr-check` or `baseline` only to have it photographed on your pull request: those tiers are photographed on every push to the base branch. A regression case for a fixed bug belongs in `nightly-check`.

4. Check the result in a unit spec too if the change is a number. See the rules above.

### Running visual tests locally

You rarely need to. The hash comparison above tells you which fixtures change, and the dev explorer shows them. To take screenshots locally, narrow the run with a tier and a title filter. The folder names of a fixture's path are part of its test title.

```bash
MERMAID_E2E_FIXTURE_TIER=pr-check pnpm exec playwright test rendering/mmd-snapshots.spec.ts --project chromium -g pie
```

Outside CI, the first run writes each screenshot to `e2e/__snapshots__/`, which git ignores, and later runs compare with those files. To compare before and after, run the command once without your change and once with it. Fonts differ between machines, so local screenshots cannot be compared with the ones CI takes.

### What to say in the pull request

Name the fixtures that show the change, or say why no fixture could show it. When the Argos build for the pull request is done, open it and check every changed or added image. Give the counts in the pull request description, for example "4 added, 0 changed".

### How visual differences are reviewed

The visual job and the Argos status are reports. They do not block a merge by themselves. A maintainer approves the differences in Argos.

Your part comes before that. Check that your change explains every changed image. A difference you cannot explain is a bug to fix, not a difference to approve.

## Browser and DOM specs

These Playwright specs assert behaviour and take no screenshots.

| Folder | What it covers | Command |
| --- | --- | --- |
| `e2e/browser` | Text measuring, themes and the hand-drawn look in a real browser | `pnpm exec playwright test browser/theme.spec.ts --project chromium` |
| `e2e/dev` | The dev server's diagram explorer | `pnpm exec playwright test --project dev` |
| `e2e/language` | The editor integrations (CodeMirror, Monaco, the worker) | `pnpm exec playwright test language --project chromium` |
| `e2e/platform` | The published packages installed into small apps and built with several bundlers; the CDN build | `pnpm exec playwright test platform/cdn.spec.ts --project chromium` |
| `e2e/dom` | The DOM adapter: `run()`, `mount()`, the error image, HTML labels, click handling | `pnpm e2e:dom --project=chromium` |

`pnpm e2e` runs the fixture screenshots and everything in the first four rows. `pnpm e2e:dom` has its own Playwright config, [`e2e/dom/playwright.config.ts`](../../../e2e/dom/playwright.config.ts), and its own page server. Playwright starts the page server it needs. Install the browser once with `pnpm exec playwright install chromium`.

Write a browser spec when the behaviour cannot be observed in Node: something the browser computes, an event, or the result of loading a built bundle. If the same thing can be asserted on the SVG string, write a unit spec instead. A spec that asserts behaviour does not also take a screenshot.

## Size and speed gates

Mermaid has limits on how much code a page loads and on how long a render takes. CI measures both, so that a change that makes Mermaid larger or slower is seen in its own pull request and not months later.

**Size.** Two sizes are measured, both as gzip-compressed bytes of the production bundle. The first is the entry point with everything it imports statically: the code every page loads before any diagram is drawn. The second is what a browser loads to draw one flowchart: that entry plus the flowchart's own chunk. Each has a limit in [`packages/mermaid/size-budget.json`](../../mermaid/size-budget.json). The first is checked by a unit spec, so `pnpm test` fails when it is exceeded. The second is checked by the bench job in CI.

**Speed.** On a pull request, the bench job counts the CPU instructions that a set of renders takes in Node, with your change and without it. Instruction counts vary far less between runs than times do on a shared CI machine. The job also loads the current code and Mermaid 12 in a browser and renders a few diagrams with each. The full timing comparison against Mermaid 12 over the whole bench corpus runs every night. The job also renders every diagram of the bench corpus once and fails if one of them no longer renders.

The result is posted as a comment on the pull request and updated on each run. On a pull request from a fork, a follow-up `workflow_run` workflow (`Fork PR comments`) posts the bench and structural-audit comments from the uploaded artifacts once `CI` finishes.

To check the size locally:

```bash
pnpm vitest run packages/bench/src/core-size.spec.ts     # the entry point's limit
pnpm --filter @mermaid-js/bench size-report              # gzip bytes per diagram chunk, as a table
```

To run the pull request bench locally, give it the commit to compare with. It needs Chromium, and it counts instructions only on Linux with `perf` available.

```bash
pnpm --filter @mermaid-js/bench pr --base origin/develop
```

If a change exceeds a size limit, first look for code that the entry point imports and only one diagram needs, and move it to that diagram's package. Do not edit the limit. A limit is raised only by a maintainer's decision.

## Looking at fixtures in the dev explorer

```bash
pnpm dev
```

This starts the dev server and prints the addresses it listens on. The diagram explorer is at `/dev/`. It lists the same fixtures that CI photographs, folder by folder, and rebuilds and reloads when you change source code or a fixture. Use it to look at a fixture while you change the code that draws it. The folder `dev-diagrams/` at the root is also listed there and is a place for diagrams you are working on.

The port is derived from the path of your checkout, so two checkouts do not collide. Set `MERMAID_DEV_PORT` to choose it.

## What runs on `git push`

`git push` runs a hook, [`.husky/pre-push`](../../../.husky/pre-push), which runs [`tools/pre-push/cli.ts`](../../../tools/pre-push/cli.ts). The hook checks what your branch changes since it left the base branch. It does not run the unit suite or the build. CI does that.

- If the push changes only documentation (Markdown files and the `docs/` folder), the hook runs Prettier on the changed files. Markdown that code reads, such as a test snapshot, a fixture or a changeset, does not count as documentation.
- For any other push, the hook runs these checks at the same time and reports every failure, not only the first:

  | Check | What it runs |
  | --- | --- |
  | `eslint`, `prettier` | ESLint and Prettier on the changed files |
  | `cspell` | The spell check on the changed `.ts` files under `packages/` (not `packages/docs` or a `generated/` folder) and the changed `.ts` and `.js` files under `tools/`. No other changed file is checked. When the spell check's own configuration changed, it runs on all files of that kind |
  | `knip` | The search for unused files, exports and dependencies |
  | `typecheck` | `tsc` for every package, incrementally |
  | `check:deps`, `check:licenses` | What published packages depend on, and the licences of those dependencies |
  | `check-generated` | That generated files match their sources |
  | `structural audit` | Dead code, import cycles, crossed package boundaries and complexity that the change introduces |

- If the hook cannot find the commit where your branch left the base branch, it runs the full `pnpm check`.

Each check writes its log to `node_modules/.cache/pre-push/`. To run some of the checks again without pushing, name them:

```bash
pnpm exec tsx tools/pre-push/cli.ts typecheck knip
```

`PRE_PUSH_FULL=1 git push` runs the full `pnpm check` in place of the hook's checks. `PRE_PUSH_BASE=<commit> git push` tells the hook which commit to compare with.

If a check reports that a generated file is out of date, run `pnpm regen` and commit what it writes. Never edit a generated file by hand.

## What CI runs on a pull request

The workflow is [`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml). Its first job, **Scope**, looks at the files the pull request changes and decides how much has to run:

- A pull request that changes only documentation runs the lint job and the tests of any code that reads the changed files.
- A pull request that changes only TypeScript source in packages, fixtures and vitest snapshots runs the unit specs that the change can reach through imports, plus the specs that read the fixture corpus when a fixture changed.
- Any other pull request runs every unit spec. A push to the base branch always runs every unit spec.

| Job | What it checks | Required to merge |
| --- | --- | --- |
| Scope | Decides what the other jobs run | Through "Check and build" |
| Related unit tests | For a pull request that changes only source, fixtures and snapshots: finds the unit specs the change can reach through imports, for the unit test job to run | Through "Check and build" |
| Lint and static checks | ESLint, Prettier, the spell check, unused code, dependency and licence rules, generated config and grammar files | Through "Check and build" |
| Typecheck | `tsc` for every package | Through "Check and build" |
| Build | Every package builds | Through "Check and build" |
| Structural audit | Dead code, import cycles, crossed package boundaries and complexity that the change introduces | Through "Check and build" |
| Unit tests (six parallel parts) | The vitest suite, or the part of it the Scope job selected | Through "Check and build" |
| Tests of code that reads the docs | Specs of code that reads a changed documentation file or changeset | Through "Check and build" |
| Check and build | Passes only when each job above passed or was left out by the Scope job | Yes. The workflow names it as the check to require |
| Platform specs | The Playwright specs in `e2e/platform` | Yes. The workflow names it as a required check |
| Browser and dev explorer specs | The other Playwright behaviour specs: `e2e/browser`, `e2e/dev`, `e2e/language` | Yes. The workflow names it as a required check |
| Visual baseline | Photographs the fixtures the change renders differently and uploads them to Argos | No. It is a report. A maintainer approves the differences in Argos |
| Bench gates | The size a flowchart render loads, one render of every bench corpus diagram, and the speed comparison | The job fails on the size limit and on a diagram that no longer renders. The speed comparison is reported only. The workflow does not say whether the job is a required check |
| DOM adapter | `pnpm e2e:dom` in Chromium | The workflow does not say |
| Smoke render (node20) | One render through the `mermaid` package on Node 20, without a browser | The workflow does not say |
| Smoke render (chromium) | One render of the built package, loaded as one bundled module in Chromium | The workflow does not say |

Which checks block a merge is set in the repository's branch protection, not in the workflow file. The column above repeats what the workflow file says about it.

A nightly build photographs every fixture in every tier, and separate nightly workflows run the full timing bench and a fuzz test of the parsers and the SVG writer. They do not run on pull requests.

## Which tests do I run?

```mermaid
flowchart TD
  start["What did you change?"]
  start --> docs["Only documentation"]
  start --> pkg["One diagram package"]
  start --> shared["packages/core or packages/shared"]
  start --> dom["The DOM adapter, the dev server or code that needs a browser"]
  start --> gen["A schema, a grammar file or a manifest"]

  docs --> prettier["pnpm prettier --check on the files"]

  pkg --> unit["pnpm vitest run packages/diagram-TYPE"]
  unit --> conf["pnpm vitest run packages/conformance/src/TYPE"]
  conf --> static["typecheck and eslint for both packages"]
  static --> draws{"Does the output change?"}

  shared --> all["pnpm test"]
  all --> draws

  draws -- yes --> hashes["visual:hashes before and after, then compare"]
  draws -- no --> push["git push: the hook runs the static checks"]
  hashes --> covered{"Does a changed fixture show it?"}
  covered -- yes --> name["Name the fixtures in the pull request"]
  covered -- no --> extend["Extend a fixture, or add one"]
  extend --> name
  name --> push

  dom --> e2e["pnpm e2e:dom or the matching playwright spec"]
  e2e --> push

  gen --> regen["pnpm regen, commit what it writes"]
  regen --> all

  prettier --> push
  push --> ci["CI runs the unit suite, the build, the browser specs and the gates"]
```

Replace `TYPE` with the diagram type, for example `pie`. The static commands for one package are:

```bash
pnpm --filter @mermaid-js/diagram-pie typecheck
pnpm --filter @mermaid-js/conformance typecheck
pnpm eslint --quiet packages/diagram-pie packages/conformance/src/pie
```

## If you know v12

The Cypress suite is gone. Rendering tests that were Cypress specs with inline diagram strings are now `.mmd` fixtures photographed by one Playwright spec, and behaviour is tested in vitest on the SVG string. There is no jsdom: a unit test never touches a DOM.
