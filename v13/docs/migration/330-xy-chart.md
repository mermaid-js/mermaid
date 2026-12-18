## XY chart

The XY chart parser accepts the v12 language for `xychart` and `xychart-beta` (oracle parity over
every e2e fixture, the v12 spec strings and the syntax page; grammar in
[syntax/xychart.md](./syntax/xychart.md)), and the layout is v12's orchestrator, checked against
v12's chart builder to 0.01 px. What changes in config and drawing (spec #426):

| v12 | v13 | Why |
| --- | --- | --- |
| Unquoted text lost the blanks between its words: `title Sales Report` drew `SalesReport`, `x-axis [jan feb, mar]` a first category `janfeb` | One space wherever blanks separate the words (`Sales Report`, `jan feb`); the ends are trimmed and quoted text is kept as written. A line break after a blank is one of the blanks; without one it still ends the statement | #683, as v12's fix mermaid-js/mermaid#8575 |
| A word starting with `vertical` or `horizontal` was read as the orientation anywhere, so `title verticality`, `x-axis Verticals` and `line horizontals [1]` failed to parse | They are the orientation only right after `xychart` (or `xychart-beta`) and its blanks; anywhere else they are text | #8529 |
| `xyChart.useMaxWidth: false` was ignored: the chart always scaled to its container | Honoured: `false` writes the canvas's `width` and `height`; the default (`true`) is unchanged | D387 |
| A `%%{init: {"config": …}}` key went under the detected type, `xychart`, which nothing read | It goes to the `xyChart` section, as `initialize()`, front matter and `%%{init: {"xyChart": …}}` do (the plugin's `configSection`) | Choice, for the maintainer (#513) |
| A config value of the wrong type was used as it was: `width: "wide"` drew `NaN` sizes, `showDataLabel: "no"` counted as true | A number, or a numeric string as its number, for a number key, and a boolean for a boolean key; anything else draws with the default and one `XYCHART_CONFIG_INVALID` warning per key. Numbers outside the schema's range are still taken, as v12 took them (`plotReservedSpacePercent: 20`, a negative padding) | Choice, for the maintainer (#513), as radar's config row (D356) |
| A `chartOrientation` other than `horizontal` (`diagonal`, `HORIZONTAL`) drew a vertical chart, silently | The same vertical chart, with one `XYCHART_CONFIG_INVALID` warning | Choice, for the maintainer (#513) |
| 12.2.0's default config holds a `$ref` key in `xyChart.xAxis` and `yAxis` | Accepted and ignored, with no warning, so a copy of that config still works; the axes' defaults are their keys' own | Choice, for the maintainer (#513) |
| With `showDataLabel`, every bar plot was labelled with the values of the first plot, so a second bar plot (or a bar plot after a line) showed another plot's numbers; legend swatches got labels too | Each bar plot is labelled with its own values; legend swatches get none | D382 |
| A band axis with more categories than values wrote `NaN` bars and points | Those bars and points are not drawn, with one `XYCHART_MISSING_VALUE` warning | D383 |
| A line plot with a missing band value wrote `NaN` into the line's path | The line breaks there (d3's `defined` gap): the parts on either side are drawn, nothing joins them | Choice (#509) |
| Values past ±1e300 (a 309-digit number reads as `Infinity`) wrote `Infinity` or `NaN` coordinates | Drawn at ±1e300 | D383 |
| A range with `min = max` (given or inferred) mapped values to the middle of the axis | The same, with one `XYCHART_EMPTY_RANGE` warning | D383 |
| Data labels with no room in any bar wrote `font-size="Infinitypx"` | None are drawn, with one `XYCHART_LABEL_TOO_SMALL` warning | D383 |
| Data labels took the smallest size over every bar, so one bar with no room (the lowest bar of an automatic y range is a few px high) gave every label a size of 0 or less, which browsers drew at the inherited size | A bar with no room gets no label; the others are drawn at the smallest size that fits them. `XYCHART_LABEL_TOO_SMALL` only when no bar of the chart has room | D611, #537, D748 |
| Each bar plot's data labels took that plot's own size, so two bar plots in one chart could show numbers of 20 px and 40 px | Every bar plot's labels are drawn at one size, the smallest that fits among the bars of all bar plots that have room, capped at `yAxis.labelFontSize` (14 px by default); a length-limited short stub bar under 8 px whose thickness fits larger text places its label outside the bar tip instead of shrinking the whole chart | D748, D857, #1308, #1374 |
| Bar data labels sat under line plots that struck through them and collided with line point labels | Colliding bar data labels nudge along their bar (or flip outside with D749 outside ink when no inside spot clears), and colliding line point labels move to a clear side around their point; unobstructed labels keep v12's position | D857, #1374 |
| Bars always grew from the axis minimum, so negative bars on a signed range (`y-axis -20 --> 40`) grew upward like positive bars | When the y-axis range spans zero (`min < 0` and `max >= 0`), bars run from zero toward their value, and negative bar data labels anchor near the value tip | D857, #1374 |
| With `showDataLabelOutsideBar`, the label of a bar near the top (vertical) or right (horizontal) of the plot was drawn outside the plot and could leave the chart background or meet the title or legend | An outside label whose box would cross outside the plot box moves inside its bar, using the inside-bar label colour | D860, #1439 |
| A plot written before its `x-axis` kept the x values of the axis it saw, silently; on a linear axis a category x had no position | The same, with one `XYCHART_PLOT_BEFORE_AXIS` warning naming the plots; a value with no x on the axis is drawn at the axis start, on a band and a linear axis alike | D386 |
| An unclosed `accDescr {` ended in an empty description, silently | The same, with one `XYCHART_UNCLOSED_DESCRIPTION` warning | #508 |
| `mermaid.parse()` accepted a chart with no plot (`xychart` alone); the render then failed with `No Plot to render, please provide a plot with some data` | Rejected at parse, with v12's message (`XYCHART_NO_PLOT`) | Choice, for the maintainer (#508) |
| A bar whose value is below the range minimum drew with a negative height, one above the maximum past the plot | The bar is held inside the plot box, its end at the box edge | Choice, for the maintainer (#509) |
| A line whose value is past either end of an axis range drew outside the plot (over the title or axes) | The line is clipped geometrically to the plot box (preserving slope at the boundary), off-plot point labels are omitted, and the canvas keeps its configured size | D935, #9283 |
| The title, axis titles, categories, legend names and line point labels were set with d3 `.text()`: `<br>` and tags printed as written | Core's label layout: `<br>` breaks the line (a legend name of several lines takes as many rows), math and icons work, entities decode; tick numbers and data labels stay plain text. Point labels are author text like the others (a choice, #509; D385 names the rest) | D385 |
| A quoted markdown string (`` "`**bold** text`" ``) in the title, an axis title, a category, a plot name or a point label was drawn as written, backticks and `**` included; a written `\n` was shown as written | Markdown, without its backticks, in every one of those label kinds: the parser marks the text (`XyChartModel.markdownStrings`; the text keeps its backticks, as v12's DB did). Any other text is plain: `**x**`, `_x_` and a code span are drawn as written, and a written `\n` breaks the line like `<br>`. A bare backtick outside quotes stays a lexical error, as in v12. A plain label with an emphasis pair gives one `MARKDOWN_NOT_READ` warning per render. `markdownAlwaysOn: true` (global or `xyChart.markdownAlwaysOn`) draws every one of those labels as markdown; a number (a numeric category) stays a value | #1368 |
| Line point labels in the line's colour | The same (near-white on the redux and base palettes, as in v12) | D384 |
| `format: 'ascii'` | Draws the plots on labeled axes with a collision key | D931 |

### XY chart theme colours

v12 read `themeVariables.xyChart` (`backgroundColor` … `plotColorPalette`), merged over
theme-default's block. v13 keeps that nested object and adds a flat name for each key
(`xyChartBackgroundColor` … `xyChartPlotColorPalette`, CSS `--mermaid-xyChartTitleColor`, …); the
flat name wins when both are set (D335, D540). `plotColorPalette` takes a comma-separated string, as
in v12, or an array; each theme's ten colours are v12's (D381). Every other value is v12's in all
eleven themes, but (`packages/conformance/src/xychart/theme.spec.ts` lists each one):

| Themes | v12 | v13 | Why |
| --- | --- | --- | --- |
| `redux` | No `dataLabelColor`: theme-default's `#131300` | The theme's `primaryTextColor`, `#28253d` | D333(b) |
| `redux-color` | No `dataLabelColor`: theme-default's `#131300` | The theme's `primaryTextColor`, `#28253d` | D333(b) |
| `redux-dark` | No `dataLabelColor`: theme-default's `#131300`, inside and outside the bars alike. Inside a bar (the default) it reads well on the light plot palette (5.5–18.6:1); outside a bar (`showDataLabelOutsideBar`) it is barely visible on the `#333333` background (1.5:1) | Inside a bar, v12's `#131300` (AA on every colour of the palette), unless the theme's `primaryTextColor` reads on the first bar colour. That is the author's first `plotColorPalette` colour when they set one, so a dark palette gets the light text where v12 kept `#131300`. Outside a bar, the new `dataLabelOutsideColor`, which is the theme's `primaryTextColor`, `#e0dfdf` (9.5:1) | D333(b), D749 |
| `redux-dark-color` | No `dataLabelColor`: theme-default's `#131300`, inside and outside the bars alike. Inside a bar (the default) it reads well on the light plot palette (5.5–18.6:1); outside a bar (`showDataLabelOutsideBar`) it is barely visible on the `#333333` background (1.5:1) | Inside a bar, v12's `#131300` (AA on every colour of the palette), unless the theme's `primaryTextColor` reads on the first bar colour. That is the author's first `plotColorPalette` colour when they set one, so a dark palette gets the light text where v12 kept `#131300`. Outside a bar, the new `dataLabelOutsideColor`, which is the theme's `primaryTextColor`, `#e0dfdf` (9.5:1) | D333(b), D749 |
| `neo` | No `dataLabelColor`: theme-default's `#131300` | The theme's `primaryTextColor`, `#333333` | D333(b) |
| `neo-dark` | No `dataLabelColor`: theme-default's `#131300`, inside and outside the bars alike. Inside a bar (the default) it reads well on the light plot palette (5.5–18.6:1); outside a bar (`showDataLabelOutsideBar`) it is barely visible on the `#333333` background (1.5:1) | Inside a bar, v12's `#131300` (AA on every colour of the palette), unless the theme's `primaryTextColor` reads on the first bar colour. That is the author's first `plotColorPalette` colour when they set one, so a dark palette gets the light text where v12 kept `#131300`. Outside a bar, the new `dataLabelOutsideColor`, which is the theme's `primaryTextColor`, `#e0dfdf` (9.5:1) | D333(b), D749 |

v12 drew every data label in `dataLabelColor`, inside or outside the bars. v13 adds
`dataLabelOutsideColor` (`xyChartDataLabelOutsideColor`) for labels drawn outside the bars
(`showDataLabelOutsideBar`), which sit on the canvas rather than on a bar. An author's
`dataLabelColor` still colours both, as in v12; `dataLabelOutsideColor` sets only the outside ones.
When neither is set, outside labels take the theme's text colour (D749).
