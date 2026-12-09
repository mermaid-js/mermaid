# Dynamic features

Browser suites for section 3, "Dynamic features", of the test plan [mermaid-js/mermaid-v13#1636](https://github.com/mermaid-js/mermaid-v13/issues/1636). Each compares v13 with v12 (conformance's `mermaid-v12`, which must be 12.4.1) in the browser. The v13 page registers the interactions, HTML labels, icons and math plugins, which v12 has built in.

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

## Math

`math.spec.ts` covers the math part of the step "Icons, math (KaTeX), HTML labels". v12 typesets TeX between `$$` with KaTeX into MathML; v13's page registers `@mermaid-js/plugin-math`, which typesets it with MathJax into SVG paths (D175). The markup cannot match, so the spec compares what a reader gets, for the cases in `math-cases.ts`:

| Case | Compared |
| --- | --- |
| Flowchart nodes (a formula, text around a formula, a tall formula) and edge labels; sequence messages, notes and participants; class and state labels | The number of formulas typeset, the size of each on the page (v13 within 0.67 to 1.5 times v12's), and the text the diagram shows around them. |
| TeX that does not parse, `$$\frac{a$$` | v12's render throws; v13 draws the diagram, shows the TeX as written and warns `MATH_ERROR`: an intended difference (D175). |
| `\href` to a `javascript:` URL | That no script runs. v12 draws `\href` in red; v13 shows the TeX as written with `MATH_ERROR`, because it does not load MathJax's `html` package: an intended difference (D175, R-SEC-2). |

Two further cases differ on purpose. v12 typesets a participant only in the top box and leaves the bottom box empty; v13 typesets both (D176). v12's size is the browser's MathML layout, so v13's paths for a tall formula are 1.5 times v12's height in Chromium, and within range in WebKit (D175).

What the diagram draws without `@mermaid-js/plugin-math` is `../plugins-absent/`'s. How the glyphs look stays a manual check.

## HTML labels

`html-labels.spec.ts` covers the HTML labels part of the step "Icons, math (KaTeX), HTML labels". v12 draws flowchart labels as HTML in a `<foreignObject>` by default; v13's page registers `@mermaid-js/plugin-html-labels`, which does it for every label core lays out (D694, D697). Each case of `html-label-cases.ts` is rendered and mounted, then each `<foreignObject>` label is read:

| Case | Compared |
| --- | --- |
| Plain text, `<b>`/`<i>`/`<u>`/`<s>`, `<br>`, a markdown string, edge labels, subgraph titles, lists, tables, an inline `style`, class and state labels | The label's role (`nodeLabel`, `edgeLabel`), its lines, the elements in it, the size of its content (within 0.8 to 1.25 times v12's) and its inline colours. |
| Links (`https:`, `target="_blank"`, `javascript:`) | Each link's `href` and `target`; `rel` is reported, not compared. |
| An inline PNG with a `width`, with none beside text, and alone | Each image's size. v13 keeps a `width` the author set: an intended difference (D858). |
| `List<T>`, `<iframe>`, `<script>`, `<img onerror>` | What the reader sees, and that no script ran. v13 shows a tag not on its list as written: an intended difference (D694, D854). |
| `htmlLabels: false`, a sequence message | The text drawn outside HTML labels. Both are intended differences: v13 draws `<b>` bold in SVG text (R-TEXT-3, D566), and draws sequence text as HTML labels (D697). |

What the diagram draws without `@mermaid-js/plugin-html-labels` is `../plugins-absent/`'s. How the labels look stays a manual check.

## Click callbacks and links

`click.spec.ts` covers the step "Click callbacks and links", for each type that has them. Each case of `click-cases.ts` is drawn with `securityLevel: 'loose'`, which callbacks and actor menus need in both versions; v13's page registers `@mermaid-js/plugin-interactions` (D554, D854). The page uses v12's call pattern, `render()`, then the svg inserted and `bindFunctions(el)`, and clicks each target with the mouse. Requests to `https://example.com/` are recorded and answered with 204, so the page never leaves.

| Case | Compared |
| --- | --- |
| flowchart `click A "url"` (with `_blank`), `click A href "url" "tip" _self`; class `link` and `click … href`; gantt `click … href`, on the label and the bar; agentflow `click a "url"` | Where each click goes, and whether in a new tab. |
| flowchart `click A callback`, `call fn()`, `call fn("x, y", 2)`, `click A,B call fn()`; class `callback` and `click … call`; gantt `click … call`, on the label and the bar; agentflow `click b fn` | Which callbacks run, how often, and with which arguments (the node id when none are given). |
| sequence `link` and `links`, a click on the top box, on a menu link, a second click, and a click on the bottom box | Which menu links are shown, where a menu link goes, and whether a second click closes the menu. |

The `securityLevel` each of these needs is `security-level.spec.ts`'s; tooltips are `tooltips.spec.ts`'s.

## Accessibility

`a11y.spec.ts` covers the step "Accessibility". Each case of `a11y-cases.ts` is one diagram with `accTitle` and `accDescr`, for 22 types (block and mindmap refuse them in both versions). The spec compares:

| Case | Compared |
| --- | --- |
| One diagram per type, and a two-line `accDescr { … }` | The accessible name and description that `aria-labelledby` and `aria-describedby` lead to, and `aria-roledescription`. `role` is reported, not compared: v13 gives every diagram `role="img"`, v12 mostly `graphics-document document` (D29). |
| Two copies of each diagram on one page | Any id that occurs twice, and whether each SVG's `aria-*` references stay inside it. |
| Flowchart and class links | What each Tab press focuses, in order, and where Enter goes. WebKit presses Option+Tab, because its Tab skips links as Safari's does. |

Six cases differ on purpose. C4 (D453), kanban (D742) and timeline (D133) now get a name and description. In the three flowchart cases `aria-roledescription` is `flowchart`, not v12's `flowchart-v2`, which MIGRATION.md records but no decision names. Playwright's aria snapshot of each diagram is in the JSON. A real screen reader stays a manual check.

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
  @mermaid-js/plugin-html-labels@v13-beta @mermaid-js/plugin-icons@v13-beta \
  @mermaid-js/plugin-math@v13-beta

cd <repository>
MERMAID_UNDER_TEST=~/mermaid-v13-beta-test pnpm exec playwright test -c e2e/dynamic-features/playwright.config.ts --project chromium
MERMAID_UNDER_TEST=~/mermaid-v13-beta-test pnpm exec tsx e2e/dynamic-features/build-report.ts
```

The page is then bundled against that folder's packages, and the report goes to `report-<mermaid version>/`. The page server uses port 9331 instead of 9330, so a server left running for the source is never reused.

## Output

All output is local and ignored by git.

- `report/index.html`: for each browser, the matrix of levels and inputs, then each pair that is not the same as v12, with both observations and the reason; then the tooltip, icon, math, HTML label, click and accessibility cases, each with both observations.
- `report/summary.md`: the same as text.
- `report/data/<browser>/<level>--<input>.json`, `tooltip--<case>.json`, `icon--<case>.json`, `math--<case>.json`, `html--<case>.json`, `click--<case>.json` and `a11y--<case>.json`: the raw observations, with the console errors of each side.
- `playwright-report/`: Playwright's own HTML report.
