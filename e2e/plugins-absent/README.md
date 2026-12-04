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

## Run

```bash
pnpm exec playwright test -c e2e/plugins-absent/playwright.config.ts --project chromium
pnpm exec tsx e2e/plugins-absent/build-report.ts
```

`--project firefox` and `--project webkit` run the other browsers.

## Output

All output is local and ignored by git.

- `report/index.html`: per browser, a pass/fail table, then each case with the three screenshots side by side, their warnings, the checks and any console output.
- `report/summary.md`: the same results as a text log.
- `report/img/<browser>/<case>__<render>.png` and `report/data/<browser>/<case>__<render>.json`: the raw results.
- `playwright-report/`: Playwright's own HTML report, with the screenshots attached to each test.

A failed check makes the test fail (soft assertions, so every check of a case is reported).
