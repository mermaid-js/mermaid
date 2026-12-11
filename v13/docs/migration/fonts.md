## Default font

Every built-in theme draws and measures text in one stack (D895):

```css
Arimo, Arial, "Liberation Sans", Helvetica, sans-serif
```

| Theme | v12 font | v13 font |
| --- | --- | --- |
| `classic`, `classic-dark` (v12's `default` and `dark`), `base`, `forest`, `neutral` | `"trebuchet ms", verdana, arial, sans-serif` | The stack above |
| `redux`, `redux-color`, `redux-dark`, `redux-dark-color` | `"Recursive Variable", arial, sans-serif` | The stack above |
| `neo`, `neo-dark` | `arial, sans-serif` | The stack above |

The `fontFamily` config default is the same stack, without v12's trailing `;`. Font size and
weight stay as each theme had them.

**Why.** Arimo, Arial, Liberation Sans and Helvetica have the same advance widths, so one metric
table sizes the boxes right whichever of them draws the text: Arial on macOS and Windows,
Liberation Sans or Arimo on Linux. Trebuchet MS and Verdana have no open font with the same
widths, so on a Linux server or in a container their text was sized for a font that was not
there. Nothing loaded Recursive, and the table measurer sized it as Arial. Arimo comes first so
that a page which loads it draws the same glyphs on every platform; a page that does not load
it loses nothing. Mermaid ships no font file and emits no `@font-face`.

Text in the classic themes is a little narrower than in Trebuchet MS, and boxes shrink to fit it. The
sans table is read from Arimo; it equals v12's Arial widths except bold `µ` (D897).

**Getting the v12 font back.** Set `fontFamily` to the v12 value, in `initialize()` or in the
diagram's front matter. It also sets `themeVariables.fontFamily`, which drawing and measuring
use:

```js
mermaid.initialize({ fontFamily: '"trebuchet ms", verdana, arial, sans-serif' });
```

```yaml
---
config:
  fontFamily: '"Recursive Variable", arial, sans-serif'
---
```

A page can also set `--mermaid-fontFamily` on a parent element. With `run()` and `mount()` the
SVG draws with it and is measured with it, because they read it from the element. `render()`
does not read it: SVG from `render()` placed under such a parent draws in that font but was
measured in the config's `fontFamily`, so set the same `fontFamily` in the config as above.

Where a canvas is available (a browser, or a worker with `OffscreenCanvas`), text is measured in
the font the browser draws, and nothing more is needed. Where none is (Node, a worker without
one) and under `deterministic: true`, which also overrides a custom measurer, text is measured
with metric tables. Core's built-in tables are the sans table (Arimo, Arial, Liberation Sans,
Helvetica) and Courier New. Trebuchet MS and Verdana are no longer built in: pass their table in
`fontTables` (D645), or they are measured as Arimo.

```js
import trebuchet from 'mermaid/fonts/trebuchet-ms.json' with { type: 'json' };
import verdana from 'mermaid/fonts/verdana.json' with { type: 'json' };

mermaid.initialize({
  fontFamily: '"trebuchet ms", verdana, arial, sans-serif',
  fontTables: [trebuchet, verdana],
});
```

Recursive is measured as Arimo unless its ready-made table (`mermaid/fonts/recursive.json`) is passed
in `fontTables` the same way. For loading Arimo, server-side rasterization packages, emoji and CJK
rules, and generating custom tables with `mermaid font-table`, see the
[Fonts guide](../../packages/docs/config/fonts.md).
