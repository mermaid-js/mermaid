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
- **Syntax.** The plugin reads what `@zenuml/core` 4.17.0 draws, checked by the plugin’s
  frozen layout parity fixture (`core-parity.fixture.json`): several participants on one line, emoji
  participants (`[rocket]Prod`) and `[name]` shortcodes, bare self calls, call chains, `ref(Title,
  A, B)`, `name = new Type()` as a `name:Type` lifeline. A line still being typed (a fragment
  header with no body, or a statement the end of the text cuts off) draws what came before it
  with a `ZENUML_INCOMPLETE` warning, where v12 drew it silently; forms ZenUML rejects stay
  errors. The parser still represents late aliases, trailing ref labels, and shortcode-prefixed
  constructors in the Mermaid AST. By default their SVG layout follows Core's interpretation.
  Set `config.zenuml.coreCompatibility: false` for the Mermaid-specific visual behavior, such as
  the empty title in `ref(A, B) ""` or the created 🚀 lifeline in
  `worker = new [rocket] Worker()`.
- **Config.** The `zenuml` config section accepts `useMaxWidth` (default `true`), `mirrorActors`
  (default `false`), `actorMargin` (default `20`, minimum `10`), `showSequenceNumbers`
  (default `true`), `coreCompatibility` (default `true` in SVG), and `markdownAlwaysOn`.
