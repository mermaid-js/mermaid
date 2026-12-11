## Default and dark themes

Mermaid v13 replaces v12's classic `default` and `dark` themes with a new light and dark pair, and makes `default` the theme used when none is configured (D907, amending D151).

| Setting | v12 | v13 |
| --- | --- | --- |
| No `theme` set | Classic lavender (`default`) | New `default` |
| `theme: 'default'` | Classic lavender | New `default` |
| `theme: 'dark'` | Classic grey dark | New `dark` |
| `theme: 'auto'` | — | New `default` (light) and new `dark` (dark) |
| `theme: 'redux-color'` / `'redux-dark-color'` | Redux colour themes | Unchanged; selectable by name |

The classic lavender `default` and classic `dark` themes are not kept under another name. Diagrams that relied on `redux-color` as the earlier v13 beta default can select `theme: 'redux-color'` (or `theme: 'redux-dark-color'`) explicitly.

Because `default` falls back to the `redux` family where a diagram has no dedicated `default` table, `timeline` under `default` draws uniform boxes (`timelineScaleColors: false`) and ignores author `cScale*` overrides. Timeline diagrams that customise `cScale*` can select a classic theme (such as `theme: 'base'`) or set `timelineScaleColors: true`.

### New theme variables

- **`clusterBkgArray` / `clusterBorderArray`** — per-container fill and border palettes for subgraphs and other containers holding nodes inside. When unset or empty, containers fall back to `bkgColorArray` and `borderColorArray`.
- **`diamondRadius`** — corner radius (in pixels) softening the four tips of diamond (`{ }`) nodes. Defaults to `4` in `default` and `dark`, and `0` in all other built-in themes. Plain `[ ]` rectangles and subgraphs keep square corners.
- **`mutedTextColor`** — secondary ink used for edge labels, transition labels, sequence signals and fragment/loop labels in `default` (`#454a68`) and `dark` (`#c5c8e2`).
