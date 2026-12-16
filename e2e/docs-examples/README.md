# Docs examples: examples and configuration work as written

A browser suite for chapter 8 of the test plan [mermaid-js/mermaid#9239](https://github.com/mermaid-js/mermaid/issues/9239), "Documentation: examples and configuration work as written". It renders every example of the docs' syntax pages as the docs site renders it, and checks that each one renders, that the config it shows works, and that its labels and fonts are drawn whole.

## What is tested

The pages listed in `pages.ts`, from `packages/docs/syntax/`. Today these are the eleven pages assigned to Per in the docs review: flowchart, gantt, gitgraph, grid-layout, ishikawa, json, kanban, mindmap, packet, pie and quadrantChart. Add a page to `DIAGRAM_PAGES` to test it.

The pages are read from `origin/develop` (with `git show`), because that is what the docs site is built from, and a test branch may have older copies of them or lack some (`json.md`). Set `DOCS_REF` to read them from another ref, or `DOCS_REF=worktree` to read the files of this checkout. Run `git fetch origin develop` first to test the latest pages. The report names the ref and commit the pages came from.

`cases.ts` collects every fenced `mermaid` and `mermaid-example` block of those pages, with its line and the heading above it. An example is named `<page>-<n>`, numbered in page order.

Each example is rendered the way the docs site renders it:

| As on the site | Here |
| --- | --- |
| The plugins the site registers: hand-drawn, HTML labels, icons, interactions, math, and the ELK, grid and tidy-tree layouts | `page.ts` |
| `securityLevel: 'loose'`, light mode, no theme | `DOCS_CONFIG` in the spec |
| An article column 688 px wide, with 16 px text on a 24 px line | `www/index.html` |

The page uses the dev explorer's local icon packs, so a run needs no network.

The grid layout (`@mermaid-js/layout-grid`) is not on every branch. `page.ts` imports a stand-in, `optional-layouts/layout-grid.ts`, an empty list, and `server.ts` swaps it for the package's source or the installed package when the target has one. The examples with `layout: grid` then fail the "plugins present" check.

## Checks

Each example is one test. Its checks are soft, so every failing check of an example is reported.

| Check | Fails when |
| --- | --- |
| renders | `render()` throws, or the drawing has no size |
| plugins present | A warning says a layout or plugin the example needs is not installed or unknown (`*_NOT_INSTALLED`, `LAYOUT_UNKNOWN`, `PLUGIN_SKIPPED`), so it is drawn with a fallback |
| config warnings | A warning says a config key is unknown, removed, unsafe or ignored (`*_CONFIG_IGNORED`), or the front matter or a directive is malformed |
| config has an effect | The example sets config (front matter `config:` or `%%{init: …}%%`), and it draws the same without it: the config it shows does nothing. The mounted drawing is compared, so config a plugin applies on mount counts |
| labels not cut | A label's text reaches more than 1 diagram px past its box (an HTML label's `<foreignObject>`) or past the drawing (an SVG label). Rotated labels are left out |
| fonts | A web font failed to load, or a label's font stack names no font the browser has, so it is drawn in a generic family |

A check that is known to fail for a reason that is not a problem, such as config that sets a default, is listed in `expected.ts` with the reason. It is reported as expected and does not fail the run. A real problem is not listed there: it stays a failure until it is fixed.

## Run

```bash
pnpm exec playwright test -c e2e/docs-examples/playwright.config.ts --project chromium
pnpm exec tsx e2e/docs-examples/build-report.ts
```

- `DOCS_PAGES=flowchart,gantt` runs only those pages.
- `--project firefox` and `--project webkit` run the other browsers.
- The first run waits for the page bundle to build, which takes a few seconds.

### Against a published release

By default the suite tests the repository's source. To test the packages npm ships, install them in a folder outside the repository and name it in `MERMAID_UNDER_TEST`, as for `e2e/plugins-absent/`:

```bash
mkdir ~/mermaid-v13-beta-test && cd ~/mermaid-v13-beta-test
npm init -y
npm install --save-exact mermaid@v13-beta @mermaid-js/plugin-hand-drawn@v13-beta \
  @mermaid-js/plugin-html-labels@v13-beta @mermaid-js/plugin-icons@v13-beta \
  @mermaid-js/plugin-interactions@v13-beta @mermaid-js/plugin-math@v13-beta \
  @mermaid-js/layout-elk@v13-beta @mermaid-js/layout-grid@v13-beta \
  @mermaid-js/layout-tidy-tree@v13-beta

cd <repository>
MERMAID_UNDER_TEST=~/mermaid-v13-beta-test pnpm exec playwright test -c e2e/docs-examples/playwright.config.ts --project chromium
MERMAID_UNDER_TEST=~/mermaid-v13-beta-test pnpm exec tsx e2e/docs-examples/build-report.ts
```

The examples still come from the docs pages of `DOCS_REF`. The report goes to `report-<mermaid version>/`, and the page server uses port 9321 instead of 9320.

## Output

All output is local and ignored by git.

- `report/index.html`: per browser, a table of the pages with each example's result, then every example that did not pass with its screenshot, checks, warnings, console messages and source. Passing examples are listed below them.
- `report/summary.md`: the same results as text.
- `report/img/<browser>/<example>.png` and `report/data/<browser>/<example>.json`: the raw results.
- `playwright-report/`: Playwright's own HTML report, with each screenshot attached to its test.
