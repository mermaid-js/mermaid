## Timeline config

- **Detection.** v12's case-sensitive `timeline` detector recognises `timeline`, `timeline LR` and
  `timeline TD` after `flowchart-v2` and before `gitGraph`. Text output keeps sections, periods
  and their events in the diagram's declared direction (D931).
- **Honoured** in the `timeline` section, with v12's effective values when unset (v12's renderer
  with its default config merged): `leftMargin` (150), `padding` (no schema default; 50, v12's
  fallback), `useMaxWidth` (true) and `disableMulticolor` (false). The top-level `fontSize` (no
  schema default since D620; 16 when unset, as in v12) is read as v12's timeline read it: each box is `0.55 × fontSize` taller than its text, and the
  TD axis starts `2 × fontSize` above the content and ends `0.5 × fontSize + 20` below it. The
  text itself is drawn at `themeVariables.fontSize`, as in v12. A `leftMargin`, `padding` or
  `fontSize` that is not a number of at least 0 is replaced by its default, with a
  `TIMELINE_CONFIG_IGNORED` warning naming the key.
- **Ignored**, as v12's timeline never read them (keys copied from the sequence config):
  `diagramMarginX`, `diagramMarginY`, `width`, `height`, `boxMargin`, `boxTextMargin`,
  `noteMargin`, `messageMargin`, `messageAlign`, `bottomMarginAdj`, `rightAngles`,
  `taskFontSize`, `taskFontFamily`, `taskMargin`, `activationWidth`, `textPlacement`,
  `actorColours`, `sectionColours` and `useWidth`. Box colours come from the `cScale`,
  `cScaleInv` and `cScaleLabel` palettes or `mainBkg` / `nodeBorder` (D258).
- **Removed**, with a `CONFIG_REMOVED_KEY` warning: `sectionFills` (D708). v12's timeline never
  read it either. Box fills come from the `cScale<n>` theme variables in the classic themes,
  otherwise from `mainBkg` or the `borderColorArray` palette (D227, D257).
- **`cScale<n>`, `cScaleLabel<n>` and `cScaleInv<n>` overrides** (D949, amends D766 and D909).
  Explicit author `cScale<n>` / `cScale` and `cScaleLabel<n>` / `cScaleLabel` overrides apply
  consistently across every theme (`default`, `dark`, `auto`, `classic`, `classic-dark`, `base`,
  `forest`, `neutral`, `redux`, `redux-dark`, `redux-color`, `redux-dark-color`, `neo`, and
  `neo-dark`), including under `useGradient: true` or a short/empty `borderColorArray`: `cScale`
  overrides box fills (and box outlines in outlined families; `neo` keeps its gradient outline)
  and `cScaleLabel` overrides box text, while untouched slots keep each theme's default paint.
  `cScaleInv<n>` / `cScaleInv` overrides the bottom rule on themes that draw one
  (`timelineScaleColors: true`, including `neo` and `neo-dark`). On themes without bottom rules
  (`default`, `dark`, `auto`, and the redux themes), numbered `cScaleInv<n>` overrides raise one
  `TIMELINE_PALETTE_IGNORED` warning per render suggesting `theme: 'classic'` (D766, D949).
- **`lineColor` overrides** (#4263). An author's `lineColor` colours the axis, the connectors and
  their arrowheads in every theme. v12's timeline never read it. Where both are set, `lineColor`
  wins over `cScaleLabel11`, which v12 drew these lines in outside the redux themes and which still
  colours the text of the boxes in slot 11. Without an author's `lineColor`, the lines keep each
  theme's default paint, also where the theme derives its own `lineColor` from `background`.
