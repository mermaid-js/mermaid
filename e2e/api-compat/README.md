# API and integration

Browser suites for section 4, "API and integration", of the test plan [mermaid-js/mermaid-v13#1636](https://github.com/mermaid-js/mermaid-v13/issues/1636).

## v12 API usage

`v12-usage.spec.ts` covers the step "`initialize`, `run`, `render`, `parse`, `detectType` as used in v12".

Each scenario in `scenarios.ts` is a typical v12 use of the public API, written as a v12 integration writes it, for example `render` and then `bindFunctions?.(el)`, `parse` with `suppressErrors`, or `run` with `querySelector`. It runs in a fresh page with v12 (conformance's `mermaid-v12` bundle, loaded as a v12 page loads it), then in a fresh page with v13, and the two results are compared.

| Verdict | Meaning |
| --- | --- |
| ✓ same as v12 | Both versions gave the same result. A few scenarios compare in their own way, which the report names. For example, v13 must have every function v12 has, and may have more. |
| ◐ intended difference | v13 differs on purpose. The scenario names the reason and the requirement, decision or migration note behind it. |
| ✗ differs | An unexpected difference: the test fails. |

A scenario that throws in v12 fails too, because then the scenario, not v13, is wrong.

## Run

```bash
pnpm exec playwright test -c e2e/api-compat/playwright.config.ts --project chromium
pnpm exec tsx e2e/api-compat/build-report.ts
```

`--project firefox` and `--project webkit` run the other browsers. The report shows each browser that ran.

### Against a published release

To test the `mermaid` that npm ships, such as a beta, install it in a folder outside the repository and name the folder in `MERMAID_UNDER_TEST` (see `../under-test.ts`):

```bash
MERMAID_UNDER_TEST=~/mermaid-v13-beta-test pnpm exec playwright test -c e2e/api-compat/playwright.config.ts --project chromium
MERMAID_UNDER_TEST=~/mermaid-v13-beta-test pnpm exec tsx e2e/api-compat/build-report.ts
```

The page is then bundled against that folder's `mermaid`, and the report goes to `report-<mermaid version>/`. The page server uses port 9321 instead of 9320, so a server left running for the source is never reused.

## Output

All output is local and ignored by git.

- `report/index.html`: for each browser, one row per scenario, with the v12 code, both results and the verdict, then the intended differences and their reasons.
- `report/summary.md`: the same as text.
- `report/data/<browser>/<scenario>.json`: the raw results, with the console errors of each side.
- `playwright-report/`: Playwright's own HTML report.
