# Releasing Mermaid v13

How Mermaid v13 packages are versioned and published. A release goes out from `master`: a push to `master` opens a *Version Packages* pull request, and merging that pull request publishes to npm. Between releases, every pull request gets preview packages ([§6](#a-pull-requests-preview)).

## 1. What gets published

<!-- BEGIN GENERATED DIAGRAM ROWS: pnpm regen -->

| Package | What it is | Users install it… |
| --- | --- | --- |
| `@mermaid-js/mermaid-base` | The unified public API (default `mermaid` instance, named methods, zero-arg `createMermaid()`, `registerPlugins()`), registry, detectors and DOM adapter, with no diagram packages bundled (D910, D925). | for small installs: `npm install @mermaid-js/mermaid-base@v13-beta` with the `@mermaid-js/diagram-*` packages they want |
| `mermaid` | The API (via `@mermaid-js/mermaid-base`), CLI and standard CDN build plus every first-party diagram, each loaded on first use. | for all diagrams: `npm install mermaid@v13-beta` |
| `@mermaid-js/mermaid-max` | `mermaid` plus every public browser-compatible first-party plugin and layout engine (`hand-drawn`, `html-labels`, `icons`, `interactions`, `math`, `layout-elk`, `layout-tidy-tree`, `layout-grid`) pre-registered as lazy loaders on its own default instance. | for v12 parity and all built-in plugins/layouts: `npm install @mermaid-js/mermaid-max@v13-beta` |
| `mermaid/slim` | A subpath of `mermaid`, not a package: exposes the same unified API as `@mermaid-js/mermaid-base` (D925), bundling only the diagrams registered with `registerPlugins()`. | to pick diagrams when `mermaid` is already installed |
| `@mermaid-js/core` | The DOM-free engine: plugin contract, parser kit, layout, SVG writer, theme, config. | never directly; `@mermaid-js/mermaid-base` brings it |
| `@mermaid-js/diagram-agentflow` | The agentflow diagram plugin (SVG, and text output from `/ascii`; `agentflow`, alias `agentflow-beta`). | with `mermaid/slim` |
| `@mermaid-js/diagram-architecture` | The architecture diagram plugin (SVG and text; `architecture-beta`), laid out by `compass`. | with `mermaid/slim` |
| `@mermaid-js/diagram-block` | The block diagram plugin (SVG, and text output from `/ascii`; `block`, `block-beta`). | with `mermaid/slim` |
| `@mermaid-js/diagram-c4` | The C4 diagram plugin (SVG; `C4Context`, `C4Container`, `C4Component`, `C4Dynamic`, `C4Deployment`). | with `mermaid/slim` |
| `@mermaid-js/diagram-class` | The class diagram plugin (SVG and text; `classDiagram` and `classDiagram-v2`). | with `mermaid/slim` |
| `@mermaid-js/diagram-cynefin` | The Cynefin framework plugin (SVG, and text output from `/ascii`; `cynefin`, alias `cynefin-beta`). | with `mermaid/slim` |
| `@mermaid-js/diagram-eventmodeling` | The event modeling plugin (SVG and text; `eventmodeling`). | with `mermaid/slim` |
| `@mermaid-js/diagram-flowchart` | The flowchart plugin (SVG, and text output from `/ascii`). | with `mermaid/slim` |
| `@mermaid-js/diagram-gantt` | The gantt chart plugin (SVG and text; `gantt`). | with `mermaid/slim` |
| `@mermaid-js/diagram-gitgraph` | The git graph plugin (SVG and text; `gitGraph`, `LR`, `TB` and `BT`). | with `mermaid/slim` |
| `@mermaid-js/diagram-info` | The info diagram plugin (SVG and text; `info`). | with `mermaid/slim` |
| `@mermaid-js/diagram-ishikawa` | The Ishikawa (fishbone) diagram plugin (SVG and text; `ishikawa`, `ishikawa-beta`). | with `mermaid/slim` |
| `@mermaid-js/diagram-json` | The JSON diagram plugin (SVG; `json`, `json-beta`, `yaml`, `yaml-beta`). | with `mermaid/slim` |
| `@mermaid-js/diagram-kanban` | The kanban board plugin (SVG; `kanban`). | with `mermaid/slim` |
| `@mermaid-js/diagram-mindmap` | The mindmap plugin (SVG, and text output from `/ascii`; `mindmap`). | with `mermaid/slim` |
| `@mermaid-js/diagram-orgchart` | The organization chart diagram plugin (SVG and text; `orgchart`). | with `mermaid/slim` |
| `@mermaid-js/diagram-packet` | The packet diagram plugin (SVG, and text output from `/ascii`; `packet`, `packet-beta`). | with `mermaid/slim` |
| `@mermaid-js/diagram-pie` | The pie chart plugin (SVG, and text output from `/ascii`; `pie`). | with `mermaid/slim` |
| `@mermaid-js/diagram-quadrant` | The quadrant chart plugin (SVG, and text output from `/ascii`; `quadrantChart`). | with `mermaid/slim` |
| `@mermaid-js/diagram-radar` | The radar chart plugin (SVG, and text output from `/ascii`; `radar`, alias `radar-beta`). | with `mermaid/slim` |
| `@mermaid-js/diagram-railroad` | The railroad diagram plugin (SVG, and text output from `/ascii`; `railroad`, `railroad-ebnf`, `railroad-abnf`, `railroad-peg` and their `-beta` aliases). | with `mermaid/slim` |
| `@mermaid-js/diagram-requirement` | The requirement diagram plugin (SVG; `requirement`, `requirementDiagram`). | with `mermaid/slim` |
| `@mermaid-js/diagram-sankey` | The sankey diagram plugin (SVG, and text output from `/ascii`; `sankey`, `sankey-beta`). | with `mermaid/slim` |
| `@mermaid-js/diagram-state` | The state diagram plugin (SVG and text; `stateDiagram` and `stateDiagram-v2`). | with `mermaid/slim` |
| `@mermaid-js/diagram-timeline` | The timeline plugin (SVG and text; `timeline`, `LR` and `TD`). | with `mermaid/slim` |
| `@mermaid-js/diagram-treemap` | The treemap plugin (SVG, and text output from `/ascii`; `treemap`, `treemap-beta`). | with `mermaid/slim` |
| `@mermaid-js/diagram-treeview` | The tree view plugin (SVG, and text output from `/ascii`; `treeView`, alias `treeView-beta`). | with `mermaid/slim` |
| `@mermaid-js/diagram-usecase` | The usecase diagram plugin (SVG; `usecase`, alias `usecase-beta`). | with `mermaid/slim` |
| `@mermaid-js/diagram-venn` | The Venn diagram plugin (SVG, and text output from `/ascii`; `venn`, alias `venn-beta`). | with `mermaid/slim` |
| `@mermaid-js/diagram-wardley` | The Wardley map plugin (SVG, and text output from `/ascii`; `wardley`, alias `wardley-beta`). | with `mermaid/slim` |
| `@mermaid-js/diagram-xychart` | The XY chart plugin (SVG, and text output from `/ascii`; `xychart`, `xychart-beta`). | with `mermaid/slim` |
| `@mermaid-js/diagram-zenuml` | The ZenUML sequence diagram plugin (SVG and text; `zenuml`). | with `mermaid/slim` |
| `@mermaid-js/layout-grid` | Grid layout engine (`layout: grid`) as an optional layout plugin, with zero runtime dependencies. | when they use `layout: grid` without `@mermaid-js/mermaid-max` |
| `@mermaid-js/plugin-interactions` | v12 click callbacks as an extension plugin. | when they use `click A callback` without `@mermaid-js/mermaid-max` |

<!-- END GENERATED DIAGRAM ROWS -->

Private workspace packages have `"private": true` and won't be published.

Every release is published under the npm dist-tag `latest`.

## 2. Versions

Each package has its own version. The first release takes every public package to `13.0.0`. After that, a `patch` gives `13.0.1` and a `minor` gives `13.1.0`, and each package counts on its own.

The packages depend on each other at exact versions (`workspace:*` in package.json, which pnpm writes as `13.0.1` when it packs). So a change to a package also releases every package that depends on it. `mermaid` depends on `@mermaid-js/core`, `@mermaid-js/mermaid-base` and every first-party diagram package (`@mermaid-js/diagram-*`), so changes to those also release `mermaid` (and `@mermaid-js/mermaid-max`), and `mermaid@13.0.1` always installs the same set. Optional packages such as `@mermaid-js/layout-elk`, `@mermaid-js/layout-grid`, `@mermaid-js/layout-tidy-tree`, `@mermaid-js/plugin-*`, `@mermaid-js/language-*` and `@mermaid-js/examples` only re-release their own dependents (for example `@mermaid-js/mermaid-max`) without releasing a new `mermaid` version.

`changeset version` does not update the two `version.ts` files that `mermaid --version` reads, so `pnpm changeset:version` runs `pnpm release:sync-version` after it.

## 3. In your PR: add a changeset

Every PR that changes a published package adds a changeset:

```bash
pnpm changeset
```

- **Packages:** pick the packages whose code you changed. Don't add their dependents (`mermaid` for a flowchart fix): Changesets adds those.
- **Bump type:** `patch`. Use `minor` only for a new feature you want called out. Never use `major`, since v13 already is the major.
- **Summary:** one line for the changelog, written for users ("Fix arrowheads on dotted edges"), not for reviewers.

It writes `.changeset/<random-name>.md`:

```md
---
'@mermaid-js/diagram-flowchart': patch
---

Fix arrowheads on dotted edges
```

A PR that only touches tests, docs, tools or private packages needs no changeset.

Never edit `version` in a package.json, `version.ts` or the CHANGELOG files by hand.

## 4. Commands

| Command | Does |
| --- | --- |
| `pnpm changeset:version` | Bumps versions, writes the CHANGELOGs and updates `version.ts`. The release workflow runs it to fill the Version Packages PR. |
| `pnpm changeset:publish` | Builds, runs `release:check-pack`, then `changeset publish && changeset tag`, which publishes each version that is not on npm yet and creates any missing git tags (including for packages published in an earlier failed run). The release workflow runs it when the Version Packages PR is merged. |
| `pnpm release:check-pack` | Packs every published package into a temp dir and checks each tarball. Publishes nothing. |
| `pnpm release:rehearse` | Versions, builds and publishes a copy of the working tree to a local registry, then installs from it and checks the result. Run it before a release is merged into `master`; the workflow does not. |
| `pnpm release:preview <dir>` | Packs every published package into `<dir>` for the pull request previews (§6). |

**The published manifest.** A `beforePacking` hook in `.pnpmfile.cjs` removes what only the workspace uses from each `package.json` as pnpm packs it: the `mermaid-source` export condition, the `./testing` subpaths and devDependencies. The file on disk is not changed. pnpm keeps a checksum of `.pnpmfile.cjs` in `pnpm-lock.yaml`, so after an edit to that file, run `pnpm install` and commit the lockfile.

## 5. A release

`.github/workflows/release.yml` runs [changesets/action](https://github.com/changesets/action) on every push to `master`:

1. **Merge `develop` into `master`** through a pull request.
2. The workflow opens or updates the pull request **Version Packages**. It holds the bumped versions and CHANGELOGs. Nothing is published yet. CI does not start on this pull request by itself: push to it, or close and reopen it.
3. **Merge the Version Packages PR.** The workflow publishes every version that is not on npm yet, pushes a git tag for each and creates the GitHub releases.
4. **Merge `master` back into `develop`**, so that `develop` has the released versions and CHANGELOGs.

### npm trusted publishing

The workflow holds no npm token. It publishes with [npm trusted publishing](https://docs.npmjs.com/trusted-publishers), and pnpm adds provenance by itself. An owner sets this up once on npmjs.com for **every** published package: package → *Settings* → *Trusted Publisher* → GitHub Actions, organization `mermaid-js`, repository `mermaid`, workflow file `release.yml`, no environment, with direct publishing enabled (not staging-only). A package without it fails its publish; add the publisher and re-run the job.

A package that is not on npm yet cannot have a trusted publisher. An owner publishes its first version by hand and adds the trusted publisher after that.

### When something goes wrong

- **Publish failed half way:** fix the cause and re-run the failed job. Versions already on npm are skipped, and `changeset tag` (with all remote tags fetched) creates any missing tags so the workflow pushes every tag and creates every GitHub release.
- **The publish stops at `release:check-pack`:** nothing is on npm yet. The message names the package and the check that failed. A `dist` with files from an older build is the usual cause: build from a clean checkout.
- **Tags missing on GitHub:** run `pnpm changeset tag` on the released commit and push the tags.
- **A bad version is on npm:** never unpublish, and never reuse a number. Fix forward with a new changeset and release. Meanwhile point `latest` back with `npm dist-tag add mermaid@<good> latest`, and `npm deprecate mermaid@<bad> "<why>"`.

## 6. Installing a release

- All diagrams: `npm install mermaid`.
- All diagrams plus the built-in plugins and layouts: `npm install @mermaid-js/mermaid-max`.
- Only the diagrams you pick: `npm install @mermaid-js/mermaid-base @mermaid-js/diagram-flowchart`, or `mermaid/slim` with `mermaid`.

### A pull request's preview

Every PR from this repository into `develop` or `master` gets preview packages on pkg.pr.new, and the pkg-pr-new bot comments their URLs on the PR (`.github/workflows/preview-packages.yml`, D886). `<n>` is the PR number:

- Everything: `npm install https://pkg.pr.new/mermaid-js/mermaid/mermaid@<n>`. The preview `mermaid` depends on the same PR's previews of its packages.
- One diagram package: install core and shared from the same PR with it. A diagram package takes them as peer dependencies, so npm would otherwise install them from the registry:

  ```bash
  npm install https://pkg.pr.new/mermaid-js/mermaid/@mermaid-js/diagram-pie@<n> \
    https://pkg.pr.new/mermaid-js/mermaid/@mermaid-js/core@<n> \
    https://pkg.pr.new/mermaid-js/mermaid/@mermaid-js/shared@<n>
  ```

## 7. Where the code is

- `.github/workflows/release.yml`: the release workflow.
- `package.json`: the `changeset:*` and `release:*` scripts.
- `.pnpmfile.cjs`: the `beforePacking` hook.
- `.changeset/config.json`: the Changesets setup.
- `tools/release/src/`: the pack checks, the rehearsal, the preview packages and the `version.ts` sync.

## 8. At the 13.0 release: v13 becomes the reference (D658)

Until 13.0, `mermaid@12` is the oracle of the conformance specs. With the 13.0 release, v13's own output becomes the reference in every area (syntax, parse results, layout values, theme values), and v12 leaves the tests. Before tagging 13.0:

1. Rebase every spec that compares with v12 on v13's output. For the theme override specs (D654), print v13's tables with the capture tool's `--v13` flag (`packages/conformance/src/override-matrix.ts` says how to run it), paste them over the `V12` literals, and delete the `DIFFERENCES` and `RESPONSE_ONLY` lists: their entries are now the expected values.
2. Rebase the captured results (D863). Run the capture against v13 for every type, so `packages/conformance/captured/v12/<type>.jsonl` becomes `captured/v13/<type>.jsonl`. Point the specs at the new files, and delete the lists of differences they read: the `divergences/*.json` files and each spec's own exception lists (`EXCLUDED`, `LISTED`, `DIFFERENCES`, …). v13's result is now the expected one.
3. Rebase the literal specs (D863): config defaults, layout values and the registered diagrams take v13's values where they listed a difference, and the error snapshots are regenerated from v13.
4. Remove v12 from `packages/conformance`: the `mermaid-v12` and `mermaid-parser-v12` dependencies, `oracle.ts`, the `src/<type>/oracle-env.ts` files, the capture command for v12, and the harvest specs and `harvest:*` scripts. The corpus the harvests produced stays. `packages/bench`, the release gate's speed baseline and the dev explorer's compare tab keep v12: they compare with it as a running program, not as the reference.
5. In `AGENTS.md`, change "v12 decides syntax" to: 13.0's accepted syntax and its meaning are the baseline; a change that rejects what 13.0 accepts, or changes what it means, needs a decision.

After that, a change to an expected value is reviewed like any other change to output, and needs a decision when it is on purpose.
