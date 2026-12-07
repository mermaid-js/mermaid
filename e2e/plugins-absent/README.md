# Optional plugins: absent, and registered

A browser suite for the test plan [mermaid-js/mermaid-v13#1636](https://github.com/mermaid-js/mermaid-v13/issues/1636), section "Optional plugins: absent, and registered", step "Each plugin absent: the diagram renders without the feature, with one warning."

Each case in `cases.ts` is one row of the plan's table: a v12 feature that v13 moved into a plugin. Each diagram is rendered three times:

| Render                         | What is checked                                                                                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| v12, nothing registered        | That it renders. The screenshot is the reference for "the fallback looks acceptable next to v12".                                               |
| v13 without the plugin         | It renders, with exactly one warning (deprecated aliases beside it are not counted), of the code the plan names, naming the package where the plan says so, and the feature is not drawn.      |
| v13 with the plugin registered | It renders, the warning is gone, and the feature is drawn.                                                                                       |

### The fallback next to v12

The plan also asks that "the fallback looks acceptable next to v12's rendering, not just 'no error'". The v13 render without the plugin is measured against the v12 render of the same diagram, both in the browser and the same way:

| Check | How |
| --- | --- |
| Same number of nodes as v12 | `g.node`, plus v12's `g.icon-shape` and hand-drawn `g.rough-node` |
| Same number of edges as v12 | `.flowchart-link` |
| Every label stays readable | Each text in the case's `labels` is in the diagram's text, compared without whitespace so a wrapped line counts |
| No label sticks out of its node more than in v12 | A label that crosses its shape's border by more than 2 px. A label placed wholly outside, such as an icon shape's label below its frame, does not count |
| Size within 0.5–2× of v12 | The diagram's `viewBox`, width and height |

The screenshots stay beside the checks, for what a number cannot judge.

v12 is conformance's `mermaid-v12` dependency (its IIFE bundle). v13 and the plugins are built from source.

### Registered in a bundled app

The plan's step "Each plugin registered in a bundled app: explicitly, through the register functions" is `bundled.spec.ts`. It installs the app `e2e/platform/bundle-plugins/` from the packed tarballs of the plugins, as an app gets them from npm, with the platform harness. The app registers the five plugins in code (`registerLayoutLoaders`, `registerIconPacks`, `registerExternalDiagrams`) and is built with Vite into a production bundle. For each case the bundled page must render the diagram with the feature drawn, without the plugin's warning and without a page error. ELK and MathJax must not be in the first scripts, and must load in their own chunk when a diagram first needs them.

The step's other half, "found by `@mermaid-js/bundler-plugin`", is not tested: D585 retired that package.

The spec packs and builds the workspace packages, so it needs a checkout where `pnpm --filter mermaid run build` passes. The first run takes a few minutes; later runs reuse the installed app from the harness cache.

## Run

```bash
pnpm exec playwright test -c e2e/plugins-absent/playwright.config.ts --project chromium
pnpm exec tsx e2e/plugins-absent/build-report.ts
```

`--project firefox` and `--project webkit` run the other browsers.

### Against a published release

By default the suite tests the repository's source. To test the packages npm ships, such as a beta, install them in a folder outside the repository and name it in `MERMAID_UNDER_TEST`:

```bash
mkdir ~/mermaid-v13-beta-test && cd ~/mermaid-v13-beta-test
npm init -y
npm install --save-exact mermaid@v13-beta @mermaid-js/plugin-hand-drawn@v13-beta \
  @mermaid-js/plugin-html-labels@v13-beta @mermaid-js/plugin-icons@v13-beta \
  @mermaid-js/plugin-math@v13-beta @mermaid-js/layout-elk@v13-beta

cd <repository>
MERMAID_UNDER_TEST=~/mermaid-v13-beta-test pnpm exec playwright test -c e2e/plugins-absent/playwright.config.ts --project chromium
MERMAID_UNDER_TEST=~/mermaid-v13-beta-test pnpm exec tsx e2e/plugins-absent/build-report.ts
```

Steps 1 and 2 then bundle the page against the packages installed in that folder. Step 3's app installs the same versions from the npm registry. The report goes to `report-<mermaid version>/` and lists each package's version. Nothing is built from the repository, so this run needs no workspace build. The page server uses port 9311 instead of 9310, so a server left running for the source is never reused.

## Output

All output is local and ignored by git. A run against installed packages writes the same files to `report-<mermaid version>/` instead of `report/`.

- `report/index.html`: per browser, a pass/fail table, then each case with the three screenshots side by side, their warnings, the checks and any console output.
- `report/summary.md`: the same results as a text log.
- `report/bundled/<bundler>/`: the bundled app's results, one JSON file per case and `img/<case>.png`.
- `report/img/<browser>/<case>__<render>.png` and `report/data/<browser>/<case>__<render>.json`: the raw results.
- `playwright-report/`: Playwright's own HTML report, with the screenshots attached to each test.

A failed check makes the test fail (soft assertions, so every check of a case is reported).
