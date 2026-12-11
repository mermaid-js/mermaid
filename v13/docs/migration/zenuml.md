## ZenUML

In v12, ZenUML lived in a separate external package (`@mermaid-js/mermaid-zenuml`) that wrapped
`@zenuml/core` and rendered Vue/HTML into the browser DOM; earlier v13 builds had no ZenUML
package and rejected `zenuml` diagrams with `UNSUPPORTED_DIAGRAM`.

In v13, ZenUML is a first-party, zero-dependency diagram package (`@mermaid-js/diagram-zenuml`),
built into `mermaid` and loaded lazily on first use:

- **Registration.** No `mermaid.registerExternalDiagrams([zenuml])` call is needed. `zenuml`
  diagrams are detected by `/^\s*zenuml(?![\w-])/` and rendered out of the box.
- **DOM-free SVG.** Output is pure, inert SVG written through `SvgWriter` (R-ARCH-1, R-SEC-2) — no
  `@zenuml/core`, no Vue runtime, no `<foreignObject>` HTML and no browser DOM dependency. It runs
  in Node, workers and browsers without a DOM; set `deterministic: true` to use font tables across
  all environments for byte-identical output (by default browsers measure text with canvas while
  Node uses font tables).
- **Themes.** ZenUML follows all thirteen v13 themes (`default`, `dark`, `redux-color`, `redux`,
  `redux-dark`, `redux-dark-color`, `classic`, `classic-dark`, `forest`, `neutral`, `base`, `neo`,
  `neo-dark`) and
  `theme: 'auto'` through its own `zenuml*` theme variables (colour variables accept
  `--mermaid-zenuml*` CSS overrides; layout lengths `zenumlActorRadius` and `zenumlGlyphBand` are
  read as numbers at render time and must be configured via `themeVariables`, D331) and shared
  `actorBkg`/`actorBorder` tokens.
- **Hand-drawn.** ZenUML is not sketched, as in v12: with `@mermaid-js/plugin-hand-drawn`
  registered and `look: handDrawn`, output matches plain SVG without warnings (D301).
- **Config.** The `zenuml` config section accepts `useMaxWidth` (default `true`), `mirrorActors`
  (default `false`), `actorMargin` (default `50`, minimum `10`), `showSequenceNumbers`
  (default `false`) and `markdownAlwaysOn`.
