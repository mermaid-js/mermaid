# Dynamic features

Browser suites for section 3, "Dynamic features", of the test plan [mermaid-js/mermaid-v13#1636](https://github.com/mermaid-js/mermaid-v13/issues/1636). Each compares v13 with v12 (conformance's `mermaid-v12`, which must be 12.4.1) in the browser. The v13 page registers the interactions, HTML labels and icons plugins, which v12 has built in.

## securityLevel

`security-level.spec.ts` covers the step "`securityLevel`: `strict`, `loose`, `antiscript`, `sandbox`".

`cases.ts` holds a matrix: each level against each input that the level decides on.

- **Levels:** unset, `strict`, `loose`, `antiscript`, `sandbox`, and an unknown value. v13 has three levels, `strict`, `loose` and `stricter` (D854). The other values are treated as `strict` with a `SECURITY_LEVEL` warning, which the spec checks.
- **Inputs:** links (`https`, with a target, `mailto:`, relative, `javascript:`, `data:`), click callbacks, and a label with an `onerror` handler.

Each pair is drawn in a fresh page with v12 and in a fresh page with v13, as a v12 integration draws it: `initialize`, `render`, the svg into the page, then `bindFunctions(el)`. The v13 page registers the interactions and HTML labels plugins, which v12 has built in. Every node is then clicked, and `observe.ts` reports what the page shows:

| Observed | How |
| --- | --- |
| Links | Each `<a>` with its text, `href` and `target`. A refused link counts as none: v12 keeps it as `about:blank`, v13 draws no `<a>`. |
| Callbacks | The calls a click on each node makes to `cb` and `fn` on `window`, with their arguments. |
| Label HTML | The HTML elements inside the labels, without the `div`, `span` and `p` each version wraps every label in. |
| Script ran | Whether `window.pwned` was set by the diagram text. A first test checks that the page would see it. |
| Warnings | v13's warning codes. Reported, and checked for `SECURITY_LEVEL`, but not compared. |

| Verdict | Meaning |
| --- | --- |
| ✓ same as v12 | Both versions showed the same. |
| ◐ intended difference | v13 differs on purpose. `intended()` in `cases.ts` gives the reason and the decision behind it. |
| ✗ differs | An unexpected difference: the test fails. |

`stricter` runs in v13 only, against what each input expects of it.

## Tooltips and hover

`tooltips.spec.ts` covers the step "Tooltips and hover". Each case in `tooltip-cases.ts` is drawn in v12 and in v13 as above, then the mouse (Playwright's, so the browser fires real hover events) moves over each node or pie slice:

| Case | Compared |
| --- | --- |
| flowchart, class, state and agentflow tooltips, in each syntax that sets one (`click … "url" "tip"`, `click … href`, with a target, `click … callback`, `click … call fn()`, class `link` and `callback`) | The text the user is shown for each node: v12's `div.mermaidTooltip`, which appears on `mouseover`, against v13's `<title>` in the node, which the browser shows (D23). |
| journey: each actor's dot on a task | The text of each dot's `<title>`, which both versions write. |
| A tooltip with markup, and one with an `onerror` handler | The same, and that no script ran. v12 draws the markup as sanitized HTML, v13 shows it as text: an intended difference. |
| pie `highlightSlice: hover` | Each slice's effective scale and opacity, at rest, under the mouse and after. v12 sets the CSS `scale`, v13 `transform: scale(…)`, so the two are multiplied. |

v12 has no other tooltips: timeline's `drawCircle` with a `<title>` is never called, and block has tooltip styles but no syntax for one. How the two kinds of tooltip look stays a manual check.

## Icons

`icons.spec.ts` covers the icons part of the step "Icons, math (KaTeX), HTML labels". Both pages register the same icon packs from `icon-cases.ts` with `mermaid.registerIconPacks`, one of them through a loader; nothing is fetched. v13's page registers `@mermaid-js/plugin-icons`, which draws them. Each icon is one path with its own `d`, so the spec finds where each version drew it:

| Case | Compared |
| --- | --- |
| flowchart icon shapes (`A@{ icon: … }`, with and without `h`), an icon in a label (`fa:fa-car`), architecture groups and services | Each icon drawn, the node it is in, and its size on the page (within 10% of v12's); the text the diagram shows. |
| A pack registered with a loader | The same, once the loader has run. |
| An icon not in its pack, in a shape and in architecture | What is drawn instead. In a shape v12 draws a `?` square, v13 nothing, with `ICON_NOT_RENDERED`: an intended difference (D291, D299). |
| An icon whose body holds `<script>`, `onerror` and `onload` | That it is drawn and no script ran. |

What the diagram draws without `@mermaid-js/plugin-icons` is `../plugins-absent/`'s. How the icons look stays a manual check.

## Run

```bash
pnpm exec playwright test -c e2e/dynamic-features/playwright.config.ts --project chromium
pnpm exec tsx e2e/dynamic-features/build-report.ts
```

Name a spec to run one suite only, for example `… playwright.config.ts tooltips.spec.ts --project=chromium`. `--project firefox` and `--project webkit` run the other browsers. The report shows each browser that ran.

### Against a published release

Install the packages in a folder outside the repository and name the folder in `MERMAID_UNDER_TEST` (see `../under-test.ts`):

```bash
mkdir ~/mermaid-v13-beta-test && cd ~/mermaid-v13-beta-test
npm init -y
npm install --save-exact mermaid@v13-beta @mermaid-js/plugin-interactions@v13-beta \
  @mermaid-js/plugin-html-labels@v13-beta @mermaid-js/plugin-icons@v13-beta

cd <repository>
MERMAID_UNDER_TEST=~/mermaid-v13-beta-test pnpm exec playwright test -c e2e/dynamic-features/playwright.config.ts --project chromium
MERMAID_UNDER_TEST=~/mermaid-v13-beta-test pnpm exec tsx e2e/dynamic-features/build-report.ts
```

The page is then bundled against that folder's packages, and the report goes to `report-<mermaid version>/`. The page server uses port 9331 instead of 9330, so a server left running for the source is never reused.

## Output

All output is local and ignored by git.

- `report/index.html`: for each browser, the matrix of levels and inputs, then each pair that is not the same as v12, with both observations and the reason; then the tooltip and icon cases, each with both observations.
- `report/summary.md`: the same as text.
- `report/data/<browser>/<level>--<input>.json`, `tooltip--<case>.json` and `icon--<case>.json`: the raw observations, with the console errors of each side.
- `playwright-report/`: Playwright's own HTML report.
