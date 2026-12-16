# Releasing the v13 beta

How Mermaid v13 packages are versioned and published, for contributors, the release master and agents. Releases are **manual** for now: the release master starts one when they want, as often as needed, either from a laptop or with the *Release beta (manual)* workflow ([§5](#from-github-actions)). [§7](#7-ci-later-in-the-oss-repo) describes the CI flow planned for when v13 moves back to `mermaid-js/mermaid`.

Agents: the `release-beta` skill (`.claude/skills/release-beta/SKILL.md`) walks through §5 step by step.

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

The private workspace packages (`bench`, `conformance`, `dev`, `tools/*`) are never published.

Every publish uses the npm dist-tag **`v13-beta`**, never `latest`, so `mermaid@latest` stays on v12 (D887). `next` is not used: it holds v12 release candidates. The alphas are over: `v13-alpha` stays at the last alpha of each package, and the older `alpha` tag stays at `13.0.0-alpha.0` (on `mermaid` it held the v11 alphas). (npm also tags the very first version of a brand-new package `latest`. That is harmless for the `@mermaid-js/*` packages, which have no stable release.)

## 2. Versions

Each package has **its own version**, on the shared line `13.0.0-beta.N`. Changesets is in pre mode with tag `beta` (`.changeset/pre.json`), so every bump, patch, minor or major, gives the next `13.0.0-beta.N` of that package. The beta numbers continue the alpha numbers (`13.0.0-alpha.4` is followed by `13.0.0-beta.5`), because Changesets counts on from the package's last prerelease. `N` counts that package's own releases, so different packages have different `N`s:

```
mermaid                          13.0.0-beta.7
@mermaid-js/core                 13.0.0-beta.3
@mermaid-js/diagram-flowchart    13.0.0-beta.6
@mermaid-js/plugin-interactions  13.0.0-beta.3
```

A package that has never been published starts at a hand-set `13.0.0-beta.0` in its package.json, which is never published itself: its first changeset (a `patch`, "feat: first release of …") makes its first release `13.0.0-beta.1`. (Packages added during the alpha start at `13.0.0-alpha.0`; their first release is `13.0.0-beta.1` all the same.)

The packages depend on each other at **exact** versions (`workspace:*` in package.json, which `pnpm pack` writes as `13.0.0-beta.6`). This has two effects:

- **A change re-releases everything that depends on it.** Changesets bumps every dependent whose pinned version no longer matches. `mermaid` depends on every diagram package and on core, so **any** release also releases a new `mermaid`, and `mermaid@v13-beta` always holds the newest set.
- **A pinned version stays pinned.** `mermaid@13.0.0-beta.7` always installs the same core and flowchart. With `^` ranges it would float onto newer betas, which can break.

| Changeset names | `changeset version` releases |
| --- | --- |
| `@mermaid-js/diagram-flowchart` | flowchart, `mermaid`, `@mermaid-js/mermaid-max` (plus the language service/server packages that peer-depend on it) |
| `@mermaid-js/diagram-class` | class, `mermaid`, `@mermaid-js/mermaid-max` (plus language packages) |
| `@mermaid-js/mermaid-base` | `@mermaid-js/mermaid-base`, `mermaid`, `@mermaid-js/mermaid-max` |
| `mermaid` | `mermaid`, `@mermaid-js/mermaid-max` |
| `@mermaid-js/core` | core, `@mermaid-js/mermaid-base`, diagrams, plugins, layouts (they depend or peer-depend on core), `mermaid`, `@mermaid-js/mermaid-max` |
| `@mermaid-js/layout-grid` | `@mermaid-js/layout-grid`, `@mermaid-js/mermaid-max` |
| `@mermaid-js/plugin-interactions` | interactions, `@mermaid-js/mermaid-max` |

`fixed` and `linked` in `.changeset/config.json` are empty on purpose, and a spec (`tools/release/src/release-config.spec.ts`) keeps them that way.

`packages/mermaid/src/version.ts` and `packages/mermaid-base/src/version.ts` hold the version `mermaid --version` and the error image report. `changeset version` does not touch them, so `pnpm release:sync-version` always runs right after it.

## 3. In your PR: add a changeset

Every PR that changes a published package adds a changeset:

```bash
pnpm changeset
```

- **Packages:** pick the packages whose code you changed. Don't add their dependents (`mermaid` for a flowchart fix): Changesets adds those.
- **Bump type:** `patch`. During the beta every type gives the next `beta.N`, and a single type keeps the changelogs consistent. Use `minor` only for a new feature you want called out. Never use `major`, since v13 already is the major.
- **Summary:** one line for the changelog, written for users ("Fix arrowheads on dotted edges"), not for reviewers.

It writes `.changeset/<random-name>.md`:

```md
---
'@mermaid-js/diagram-flowchart': patch
---

Fix arrowheads on dotted edges
```

A PR that only touches tests, docs, tools or private packages needs no changeset.

Never edit `version` in a package.json, `version.ts` or the CHANGELOG files by hand, and never run `changeset pre exit` (that ends the beta).

## 4. Commands

| Command | Does | Changes |
| --- | --- | --- |
| `pnpm release:preflight` | Checks branch, clean tree, origin, pre mode, Node, npm login, GitHub token. Prints the release plan (from `changeset status`), the versions not yet on npm and the next step. | nothing |
| `pnpm changeset version` | Applies the pending changesets: bumps versions (dependents too), writes CHANGELOGs, records them in `pre.json`. | package.json, CHANGELOG.md, `.changeset/pre.json` |
| `pnpm release:sync-version` | Writes `packages/mermaid/src/version.ts` and `packages/mermaid-base/src/version.ts` from package.json. | `version.ts` |
| `pnpm release:rehearse` | Copies the working tree, versions and builds it, publishes to a local Verdaccio, then installs and verifies all three tiers (`mermaid`, `@mermaid-js/mermaid-base`, `@mermaid-js/mermaid-max`), `mermaid/slim`, `@mermaid-js/layout-grid` and the editor adapters (`--nodes a,b` to test several Node binaries). | nothing (temp dir) |
| `pnpm release:preview <dir>` | Packs every published package as `release:publish` does, at any version, and unpacks each into its own directory under `<dir>`. `.github/workflows/preview-packages.yml` hands them to pkg-pr-new, so every PR gets installable previews on pkg.pr.new (D886). |
| `pnpm release:publish --target public …` | Packs every published package (beta-version, exact-range, workspace-leak and dangling-export gates, LICENSE added), then `npm publish --tag v13-beta` for **each version not on npm yet**. Already published versions are skipped, so only what `changeset version` bumped goes out, and a re-run after a failure finishes the set. | npm |
| `pnpm changeset tag` | Creates a git tag `<name>@<version>` for each package version that has none. | git tags |

`release:publish` options:

- `--gate <bench report.json>` checks the public gate (R-PERF-1…4, R-REL-3) on a full bench report of this commit.
- `--skip-gate "<reason>"` publishes without enforcing the gate (D159). It prints the reason and the gate's checks on the **last known bench**: `--bench-report <file>`, else `packages/bench/dist/reports/latest.json`, else the newest successful *Nightly bench* report, downloaded with `gh`. The full bench takes up to an hour, and R-PERF-3 is below 50× on CI runners (D150), so manual releases use this. Example:
  ```
  Public beta gate (R-PERF-1…4) SKIPPED by the release master: manual beta
  Last known bench, not enforced: 2026-11-04T11:02:52.881Z on blacksmith-4vcpu-ubuntu-2404, commit 639b65a
  PASS R-PERF-1  Loaded size, core + flowchart (gzip): 71.5 KB fetched by the runner (limit 80 KB)
  FAIL R-PERF-3  Warm geomean vs mermaid@12.2.0 dagre: 31.56× over 161 common diagrams (need ≥ 50×)
  …
  ```
- `--no-provenance`: npm provenance needs CI (GitHub OIDC), so it is off for a laptop publish.
- `--otp <code>` passes a 2FA one-time password, for accounts that need one on publish.
- `--dry-run` packs and lists, publishes nothing.
- `--target private` publishes to GitHub Packages as `@mermaid-chart/*` instead (D28).

## 5. Manual release (release master)

### One-time setup

- npm publish rights on `mermaid` and the `@mermaid-js` scope.
- `gh auth login` with read access to this repository: the changelog (`@changesets/changelog-github`) looks up the PR and author of each changeset, and `changeset version` fails without a `GITHUB_TOKEN`.
- An npm login for publishing. Either set up the release token below and prefix npm commands with `mermaid-release` (no 2FA prompts), or `npm login` and pass `--otp <code>` to `release:publish`. One code covers a run if you are quick, and a re-run with a fresh code skips what is already published.
- Node from `.node-version` (`nvm use 24.16.0`), `pnpm install`.

### Each release

```bash
git switch develop && git pull
mermaid-release pnpm release:preflight # 1. what would ship, and the next step

pnpm check                             # 2. lint, typecheck, tests, deps, licenses, generated files

GITHUB_TOKEN=$(gh auth token) pnpm changeset version   # 3. version (the changelog looks up each PR)
pnpm release:sync-version
pnpm exec prettier --write .changeset "packages/*/package.json"
git add -A && git commit -m "chore(release): version packages"
git push origin develop                #    or open a PR with this commit, merge it, pull

pnpm build                             # 4. build and rehearse what will ship
pnpm release:rehearse

mermaid-release pnpm release:publish --target public --no-provenance --skip-gate "manual beta"   # 5. publish

pnpm changeset tag                     # 6. tag the released versions
git push origin --tags
```

`mermaid-release` runs the command with the release token ([npm release token](#npm-release-token)). Without it, drop the prefix and add `--otp <code>` to the publish.

Run `pnpm release:preflight` again at the end: it should say *Nothing to release*.

The version commit is pushed **before** publishing so that everything on npm is on the branch. If `develop` doesn't accept direct pushes, merge the version commit through a PR, pull, and continue at step 4. Preflight then reports *Next: build and publish*.

### npm release token

The CI workflow, and optionally your laptop, publish with a granular npm token that bypasses 2FA. It is created once and replaced when it expires.

**Create it** on npmjs.com: avatar → *Access Tokens* → *Generate New Token* → *Granular Access Token*.

| Field | Value |
| --- | --- |
| Token name | `mermaid-v13-alpha-release` |
| Bypass two-factor authentication | checked: CI can't type a code |
| Allowed IP ranges | empty: GitHub runners have no fixed IPs |
| Packages and scopes | *Read and write*, *Only select packages and scopes*: package `mermaid` and scope `@mermaid-js` (the scope also covers packages the first publish creates) |
| Organizations | No access |
| Expiration | the longest npm allows for write tokens (currently 90 days); set a reminder to rotate it |

npm shows the token once. Then:

- **Allow tokens on `mermaid`.** Go to npmjs.com/package/mermaid/access → *Publishing access* and pick the option that allows a granular token with 2FA bypass. *Disallow tokens* rejects every token. Changing it needs an owner of the package.
- **CI:** `gh secret set NPM_TOKEN --env npm-alpha -R mermaid-js/mermaid`. It prompts for the value, so the token stays out of your shell history. A copy from the browser can carry an invisible character that the prompt keeps (the first beta's token ended in U+2028, and preflight then reported "not logged in"). With the token on the clipboard, this keeps only what a token can hold:
  ```bash
  pbpaste | LC_ALL=C tr -cd 'A-Za-z0-9_' | gh secret set NPM_TOKEN --env npm-alpha -R mermaid-js/mermaid
  ```

**Laptop (optional).** The token goes into the macOS Keychain, not into a file, and your own `npm login` stays as it is. One-time setup:

1. Store the token. At *password data for new item*, paste the token (it doesn't echo) and press Enter:
   ```bash
   security add-generic-password -a "$USER" -s mermaid-npm-release -w
   security find-generic-password -s mermaid-npm-release -w | cut -c1-4   # prints npm_
   ```
2. Create a release-only npm config. It holds a placeholder, not the token; keep the single quotes:
   ```bash
   printf '//registry.npmjs.org/:_authToken=${MERMAID_NPM_TOKEN}\n' > ~/.npmrc-mermaid-release
   ```
3. Add this function to `~/.bashrc` (or `~/.zshrc`), then `source` that file:
   ```bash
   # Run one command with the Mermaid npm release token (kept in the macOS Keychain).
   mermaid-release() {
     MERMAID_NPM_TOKEN="$(security find-generic-password -s mermaid-npm-release -w)" \
     NPM_CONFIG_USERCONFIG="$HOME/.npmrc-mermaid-release" \
     "$@"
   }
   ```
4. Check it. The first time, macOS may ask whether `security` can read the item: choose *Always Allow*.
   ```bash
   mermaid-release npm whoami   # the token's owner
   npm whoami                   # your own login, unchanged
   ```

Prefix only the commands that talk to npm: `mermaid-release pnpm release:preflight` and `mermaid-release pnpm release:publish …`. Don't use `--otp` with the token.

**Replace it** before it expires, or straight away if it may have leaked. Generate a new token as above, then update both copies and revoke the old token on npmjs.com:

```bash
security add-generic-password -U -a "$USER" -s mermaid-npm-release -w   # -U replaces the stored value
gh secret set NPM_TOKEN --env npm-alpha -R mermaid-js/mermaid
mermaid-release npm whoami                                               # check the new one
```

### From GitHub Actions

`.github/workflows/release-beta.yml` runs the same steps on a runner, started by hand:

```bash
gh workflow run release-beta.yml -f dry_run=true              # version, build, rehearse; push and publish nothing
gh workflow run release-beta.yml -f dry_run=false             # release
gh workflow run release-beta.yml -f dry_run=false -f gate_reason="hotfix, bench green last night"
```

You can also start it from the Actions tab: *Release beta (manual)* → *Run workflow*. It runs preflight, `pnpm check`, then `changeset version` if changesets are pending (it commits `chore(release): version packages` itself), then build and rehearsal. Unless it's a dry run, it then pushes the version commit, publishes the versions not yet on npm and pushes the tags. The run summary lists what was published. A failed run is safe to re-run: versioning is a no-op once done, and published versions are skipped.

The workflow was built while the repository was private: it publishes without provenance and skips the bench gate, with the reason given on dispatch. It is the only release workflow: the publish-on-every-merge flow, `release-v13.yml`, was removed (D886).

One-time setup:

- **Environment `npm-alpha`** (the name is kept from the alphas, so its secrets stay put): restrict it to branch `develop`, where the betas are released (`.changeset/config.json` `baseBranch`, D886). Add required reviewers if each release should be approved before it starts.
- **Secret `NPM_TOKEN`, in that environment:** the [npm release token](#npm-release-token).
- **Secret `RELEASE_BOT_TOKEN`, in that environment too:** a token allowed to push to the protected `develop` branch. Keep it out of the repository secrets: in `mermaid-js/mermaid` every writer's branch workflow can read those. A ruleset cannot exempt a single user, so the token's account goes in a team (or the token is a GitHub App's) on the ruleset's bypass list. Without the token, the run uses the workflow's own token, which only works while the branch accepts its pushes.

### Example: a flowchart fix

1. The PR fixing the flowchart adds `'@mermaid-js/diagram-flowchart': patch` and is merged.
2. Preflight shows:
   ```
   `changeset version` would release:
     @mermaid-js/diagram-flowchart  13.0.0-beta.5 → 13.0.0-beta.6
     mermaid  13.0.0-beta.6 → 13.0.0-beta.7  (dependent)
   ```
3. After steps 3 to 6, npm has `@mermaid-js/diagram-flowchart@13.0.0-beta.6` and `mermaid@13.0.0-beta.7` (which pins `diagram-flowchart@13.0.0-beta.6`). Both `v13-beta` tags moved. `core` and `plugin-interactions` were skipped, because their versions are already on npm.

### When something goes wrong

- **Publish failed half way:** fix the cause and run the same `release:publish` again. Published versions are skipped, including ones the registry's cache still reports as missing.
- **"Not found" right after a publish:** npm's cache can answer 404 for a few minutes, longest for a package's very first version (about 3 minutes for the `@mermaid-js/*` packages on 13.0.0-alpha.0). Until the cache catches up, `npm install mermaid@v13-beta` fails for users, because npm can't find the new dependencies. To check without the cache, request the tarball (`curl -I https://registry.npmjs.org/mermaid/-/mermaid-<version>.tgz`). Your npm "published" emails are also proof.
- **Tags missing on GitHub:** `git ls-remote --tags origin '*<version>'`. Create them on the released commit (`pnpm changeset tag` needs a git identity, because the tags are annotated) and push them. The workflow now checks each tag before and after pushing.
- **Versioned, never published** (preflight lists versions *not on the registry yet*): run steps 4 to 6. If changesets have been merged since, version first (step 3): a publish ships `HEAD`, and that code belongs under the new version. The unpublished beta number is simply skipped.
- **A bad version is on npm:** never unpublish, and never reuse a number. Fix forward with a new changeset and release. Meanwhile point `v13-beta` back with `npm dist-tag add mermaid@<good> v13-beta`, and `npm deprecate mermaid@<bad> "<why>"`.
- **`latest` must never move.** If a publish ever touched it: `npm dist-tag add mermaid@<current v12> latest`.

## 6. Installing a release

- Standard tier (all diagrams): `npm install mermaid@v13-beta --save-exact`.
- Max tier (all diagrams + built-in plugins and layouts): `npm install @mermaid-js/mermaid-max@v13-beta --save-exact`.
- Base tier (pick diagrams, small install): `npm install @mermaid-js/mermaid-base@v13-beta @mermaid-js/diagram-flowchart@v13-beta --save-exact`. (Or `mermaid/slim` with `mermaid@v13-beta`.) The newest `mermaid` always pins the newest diagram packages, so the `v13-beta` tags line up. To match an older `mermaid`, use the versions in `npm view mermaid@<version> dependencies`.
- Optional grid layout on standard `mermaid`: `npm install @mermaid-js/layout-grid@v13-beta --save-exact`.
- Which build is installed: `npm ls mermaid @mermaid-js/mermaid-base @mermaid-js/mermaid-max @mermaid-js/core @mermaid-js/diagram-flowchart`.

### A pull request's preview

Every PR from this repository gets preview packages on pkg.pr.new, and the pkg-pr-new bot comments their URLs on the PR (`.github/workflows/preview-packages.yml`, D886). `<n>` is the PR number:

- Everything: `npm install https://pkg.pr.new/mermaid-js/mermaid/mermaid@<n>`. The preview `mermaid` depends on the same PR's previews of its packages.
- One diagram package: install core and shared from the same PR with it, because a diagram package takes them as peer dependencies, and those keep their version numbers, so npm would install them from the registry:

  ```bash
  npm install https://pkg.pr.new/mermaid-js/mermaid/@mermaid-js/diagram-pie@<n> \
    https://pkg.pr.new/mermaid-js/mermaid/@mermaid-js/core@<n> \
    https://pkg.pr.new/mermaid-js/mermaid/@mermaid-js/shared@<n>
  ```

## 7. CI later, in the OSS repo

Once v13 moves to `mermaid-js/mermaid`, the steps of §5 run in GitHub Actions. The same tools run, with no manual commands and with provenance.

**Branch.** v13 lives on its own long-lived branch (`v13`), not on `develop` or `master`. Pre mode is state of the branch (`.changeset/pre.json`): on `develop` it would turn every v12 release into an alpha. `baseBranch` in `.changeset/config.json` becomes `v13`. At the v13 stable release, `changeset pre exit` runs on `v13` and the branch merges into `develop`.

**Pull requests** target `v13`:

1. The contributor adds a changeset (§3). The Changesets bot (a GitHub app), if installed, comments when a PR that changes a published package has none.
2. CI runs `pnpm check`, `pnpm build`, the bench and visual jobs, and `pnpm release:rehearse`, so a PR that breaks packing, installing or the published types fails before merge.

**Merge to `v13`.** The release workflow runs `changesets/action` (as `mermaid-js/mermaid` already does for v12 on `master`):

- **Changesets pending:** it opens or updates a PR titled *Version Packages (alpha)*. The PR holds the result of step 3: bumped versions, dependents, CHANGELOGs and `version.ts` (the action's `version` script runs `changeset version && release:sync-version`). Each merged PR updates it. Nothing is published yet.
- **Version Packages PR merged** (no changesets pending, versions not on npm): the action's `publish` script runs `release:publish --target public --gate …` (or `--skip-gate`), then `changeset tag`. Provenance works through npm trusted publishing (OIDC), with no token. The action pushes the tags and creates GitHub releases.

So **an alpha goes out when the release master merges the Version Packages PR.** They can do this as often as they like, many times a day, without a bot pushing to a protected branch. To publish on every merge instead, the workflow runs `release:ensure-changeset` (which adds a `mermaid` patch when a merge brought no changeset) and publishes directly. That is today's `.github/workflows/release-v13.yml`, which is turned off (`RELEASE_ALPHA` unset).

**Before the switch:**

- Add `mermaid-js/mermaid`'s release workflow as the npm trusted publisher of `@mermaid-js/core`, `@mermaid-js/diagram-flowchart`, `@mermaid-js/diagram-class` and `@mermaid-js/plugin-interactions` (it already is for `mermaid`).
- Set `repository.url` in every published package.json to `https://github.com/mermaid-js/mermaid`. npm provenance requires it to match the publishing repository, and the repository must be public.
- Set `changelog` in `.changeset/config.json` to repo `mermaid-js/mermaid`.
- Decide whether the release job runs the full bench (`--gate`, about an hour) or relies on the nightly bench (`--skip-gate`).

## 8. Where the code is

- `.changeset/config.json`, `.changeset/pre.json`: Changesets setup (independent versions, pre mode `beta`).
- `tools/release/src/`:
  - `preflight*.ts`: preflight and release plan.
  - `version-file*.ts`: `version.ts` sync.
  - `manifest.ts`: published manifest, leak, exact-range and dangling-export gates.
  - `publish*.ts`: pack and publish.
  - `public-gate*.ts`: R-PERF gate.
  - `changesets*.ts`: `ensure-changeset`.
  - `rehearse-cli.ts`: local rehearsal (consumer fixtures in `tools/release/fixtures/rehearsal/`).
  - `adapters-check.ts`, `adapters-pack-cli.ts`: the editor adapters' pack-and-install checks (fixtures in `tools/release/fixtures/adapters/`); `pnpm exec tsx tools/release/src/adapters-pack-cli.ts` runs them without a registry, in `.tmp/adapters-pack-check/`.
- `.github/workflows/release-beta.yml`: the manual release workflow (§5).

## 9. At the 13.0 release: v13 becomes the reference (D658)

Until 13.0, `mermaid@12` is the oracle of the conformance specs. With the 13.0 release, v13's own output becomes the reference in every area (syntax, parse results, layout values, theme values), and v12 leaves the tests. Before tagging 13.0:

1. Rebase every spec that compares with v12 on v13's output. For the theme override specs (D654), print v13's tables with the capture tool's `--v13` flag (`packages/conformance/src/override-matrix.ts` says how to run it), paste them over the `V12` literals, and delete the `DIFFERENCES` and `RESPONSE_ONLY` lists: their entries are now the expected values.
2. Rebase the captured results (D863). Run the capture against v13 for every type, so `packages/conformance/captured/v12/<type>.jsonl` becomes `captured/v13/<type>.jsonl`. Point the specs at the new files, and delete the lists of differences they read: the `divergences/*.json` files and each spec's own exception lists (`EXCLUDED`, `LISTED`, `DIFFERENCES`, …). v13's result is now the expected one.
3. Rebase the literal specs (D863): config defaults, layout values and the registered diagrams take v13's values where they listed a difference, and the error snapshots are regenerated from v13.
4. Remove v12 from `packages/conformance`: the `mermaid-v12` and `mermaid-parser-v12` dependencies, `oracle.ts`, the `src/<type>/oracle-env.ts` files, the capture command for v12, and the harvest specs and `harvest:*` scripts. The corpus the harvests produced stays. `packages/bench`, the release gate's speed baseline and the dev explorer's compare tab keep v12: they compare with it as a running program, not as the reference.
5. In `AGENTS.md`, change "v12 decides syntax" to: 13.0's accepted syntax and its meaning are the baseline; a change that rejects what 13.0 accepts, or changes what it means, needs a decision.

After that, a change to an expected value is reviewed like any other change to output, and needs a decision when it is on purpose.
