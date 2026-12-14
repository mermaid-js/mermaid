# ADR-6: Plugin manifest, loading paths and detector order

Status: accepted (M3.5, spec #218), rewritten for #867: plugins are registered in code, and
`mermaid` discovers nothing (D585–D590). From D40 and D41, amended by D52, D162, D163, D166 and
D167. D164 and D165 are replaced by D585; D169 and D171 are amended by D590.
R-PLUG-3, R-PLUG-4, R-PLUG-5, R-PLUG-6, R-PLUG-7, R-ARCH-6. Design: DESIGN §12.1, §12.4.

## Context

v12 shipped every diagram type in one package and registered third-party diagrams only through
`registerExternalDiagrams`, after `mermaid` had loaded. v13 splits each type into its own
package (D25) and keeps heavy and third-party plugins (ELK, math, community diagrams) out of
core's size (R-PLUG-8). That needs three things settled once for every environment: how a
package says it is a plugin, how `mermaid` comes to know about it, and in what order detectors
run, since the order decides which type a text gets and so is part of "syntax is sacred".

The M3.5 design had `mermaid` find plugins by itself: a scan of `node_modules` on first use in
Node (D165), and `@mermaid-js/bundler-plugin`, which ran the same scan at build time for Vite,
webpack, Rollup and esbuild (D164). #867 removed both, for these reasons:

- An `import()` in app code is split by every bundler, resolved by Yarn PnP and run by Node as
  it is. Discovery needed a build plugin per bundler, found nothing under PnP and found a
  different set of packages per package manager (#854).
- Discovery ran code the app never listed. An installed extension was active on every render,
  and manifest paths had to be confined because of it.
- With `package.json` already listing each plugin, discovery saved one import line per plugin.
- First-party diagrams never needed it: `mermaid` loads them from a generated table.

## Decision

**Manifest (D40, D52).** A plugin is a package whose `package.json` has a `mermaid` key, read by
`readManifest` in `@mermaid-js/core`:

- `{ "plugin": "diagram", "id", "formats"?, "detector", "entry", "export"?, "ascii"? }`: the
  detector is a tiny module loaded eagerly; `entry` (and `ascii`, for text output) load on first
  detection. `formats` lets `supportsFormat` answer without loading the package.
- `{ "plugin": "extension", "id", "entry", "export"? }`: no detector; the entry loads when the
  plugin is registered.
- `{ "plugin": "layout", "names", "entry", "config"? }`: each name is registered as one lazy
  loader (D177).

`mermaid` itself does not read manifests from disk. The manifest is for
`@mermaid-js/plugin-autoload` and the language server, which do (D586). Every manifest path must
resolve inside its package (D157's confinement). A manifest that fails is skipped with a
`PLUGIN_SKIPPED` warning, never a thrown error.

**Lazy descriptor (D586).** A diagram plugin package's main export is a `LazyDiagram`: the id,
the detector and a `loader` that imports the entry. An app registers it in one line, and a
bundler puts the entry in its own chunk without any build plugin.

**Loading paths.** A plugin reaches `mermaid` in one of these ways and in no other:

| Path | Mechanism | D-id |
| --- | --- | --- |
| First-party | `mermaid` depends on every `@mermaid-js/diagram-*`; a generated table holds each detector and a lazy `import()`. Bundlers split per type. `@mermaid-js/mermaid-base` and `mermaid/slim` hold the detectors with no bundled diagram loaders and register first-party diagrams (eager objects or lazy `{ id, loader }` entries) through `registerPlugins()`. | D40, D910, D925, R-PLUG-4 |
| In code | `registerPlugins()` (every kind, D920), `registerExternalDiagrams()` (diagrams only) and `registerLayoutLoaders()`, in every environment. `import box from 'mermaid-box'; await mermaid.registerPlugins([box])`. | D585, D586, D920, R-PLUG-6 |
| Node, on request | `await autoload(mermaid)` from `@mermaid-js/plugin-autoload`. Root: the nearest `package.json` at or above `process.cwd()`, or `{ root }`. It reads only the packages that file declares (`dependencies`, `devDependencies`, `optionalDependencies`, `peerDependencies`), each in the root's own `node_modules`, never an ancestor's. It registers them in package-name order, with a 5 s limit per import, and returns its warnings. The `mermaid` CLI has `--plugin <package>` and `--autoload`. | D589 |
| CDN | ESM build with per-type chunks plus a classic loader `mermaid.min.js` (D162); chunks load only from `cdnBase` or the loader's `data-cdn-base` (D163, D41). A third-party script pushes itself onto `globalThis.mermaidPlugins`, before or after `mermaid`, with its npm `package` name, which names it in warnings. | D162, D163, D167 |

Installing a package enables nothing (D590). Until a plugin is registered, its diagrams give
`UNSUPPORTED_DIAGRAM`, whose message names the ways to register it, and its extension does not
run. This holds for the optional first-party packages too: `@mermaid-js/plugin-interactions`,
`layout-elk`, `plugin-math` and `plugin-icons`. Diagram text can never enable a plugin
(R-PLUG-9).

The language server keeps its own opt-in (`plugins: true`, D157) and reads manifests with
`@mermaid-js/plugin-autoload`'s scan, so the editor and autoload accept and skip the same
packages (D577, D579, D589).

**Detector order (D166, D588).**

1. First-party detectors, in v12's registration order.
2. The CDN queue's third-party detectors, in the order the page queued them.
3. Registered detectors, in the order the app registered them. Autoload registers through the
   same call, so its plugins are here, in package-name order.

A CDN-queue plugin with a first-party id or type is skipped with a warning. Replacing a
first-party type needs `registerExternalDiagrams(…, { replace: true })`, whose detector then
takes that type's first-party slot. Two queued packages with one diagram id, extension id or
layout name: the one queued first wins. A registration in code beats the queue, silently, for
every kind (a queued extension whose id is registered in code is not loaded). Extension hooks run
in the same order. A draw waits for a queued plugin that is still loading for a bounded time,
then renders without it (`PLUGIN_SKIPPED`).

## Consequences

- Output does not depend on the file system, the package manager or the order CDN scripts
  finish loading in (R-ARCH-6): the set of plugins and their order are what the app or the page
  wrote. Autoload keeps this for the set as well, because it reads only declared packages, so a
  package npm or Yarn hoists as someone else's dependency is never found (D589). A new package
  can never change how an existing first-party text is read.
- No plugin code runs unless the app asked for it: by a registration, by calling autoload, or by
  a script tag. An app's own declared dependencies are trusted (unlike an opened clone, D157),
  so autoload runs their code: detectors at registration, entries on first use.
- Explicit registration costs one import and one register line per plugin. Apps that relied on
  discovery in the v13 alphas add those lines or call autoload.
- `mermaid` has no Node entry, no `discovery` config key and no `mermaid/discovered` or
  `mermaid/node-scan` export; `@mermaid-js/bundler-plugin` is retired.
- `renderSync`, `detectType` and `supportsFormat` do not wait for a CDN-queue plugin that is
  still loading; callers `await preload()` first.
- The CDN loader needs ES2022 module support (R-ARCH-8); there is no full non-lazy IIFE (D162).
