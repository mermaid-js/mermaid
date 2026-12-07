## ZenUML

In v12, ZenUML lived in a separate external package (`@mermaid-js/mermaid-zenuml`) that wrapped
`@zenuml/core` and rendered Vue/HTML into the browser DOM; earlier v13 builds had no ZenUML
package and rejected `zenuml` diagrams with `UNSUPPORTED_DIAGRAM`.

In v13, ZenUML is a first-party, zero-dependency diagram package (`@mermaid-js/diagram-zenuml`),
built into `mermaid` and loaded lazily on first use:

- **Registration.** No `mermaid.registerExternalDiagrams([zenuml])` call is needed. `zenuml`
  diagrams are detected by `/^\s*zenuml(?![\w-])/` and rendered out of the box.
- **DOM-free SVG.** Output is pure, inert SVG written through `SvgWriter` (R-ARCH-1, R-SEC-2) — no
  `@zenuml/core`, no Vue runtime, no `<foreignObject>` HTML and no browser DOM dependency. It
  renders identically in Node, workers and browsers.
- **Themes.** ZenUML follows all eleven v13 themes (`redux-color`, `redux`, `redux-dark`,
  `redux-dark-color`, `default`, `dark`, `forest`, `neutral`, `base`, `neo`, `neo-dark`) and
  `theme: 'auto'` through its own `zenuml*` theme variables (`--mermaid-zenuml*`, D331) and shared
  `actorBkg`/`actorBorder` tokens.
- **Text output.** `format: 'ascii'` renders ZenUML diagrams as text via the lazily loaded
  `@mermaid-js/diagram-zenuml/ascii` entry (D76).
- **Editor tooling.** The `@mermaid-js/diagram-zenuml/language` facet provides syntax
  highlighting, diagnostics, symbols and folding for `@mermaid-js/language-service`, CodeMirror
  and Monaco (R-LANG-8).
- **Hand-drawn.** ZenUML is not sketched, as in v12: with `@mermaid-js/plugin-hand-drawn`
  registered and `look: handDrawn`, output matches plain SVG without warnings (D301).
- **Config.** The `zenuml` config section accepts `useMaxWidth` (default `true`), `mirrorActors`
  (default `false`), `actorMargin` (default `50`, minimum `10`) and `showSequenceNumbers`
  (default `false`).
