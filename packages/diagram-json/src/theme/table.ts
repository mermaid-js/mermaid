/**
 * The JSON diagram's theme table (`DiagramPlugin.theme`, D331, D795), keyed by nothing but the
 * palettes and the shared variables, never by a theme name (D152).
 *
 * - **Header fill and border** go by the box's depth: `jsonHeaderBkg<n>` and `jsonBorder<n>` are
 *   slot `n` of `bkgColorArray` and `borderColorArray` where the theme (or the author) carries
 *   the palette, else one header fill (`clusterBkg`) and the monochrome border
 *   (`primaryBorderColor`). There is one of each per slot of a shared palette (`DEPTH_SLOTS`);
 *   the renderer starts again at the first past the palette's last colour. The rules are
 *   written out, not built in a loop: `gen:theme` reads which shared variables they name.
 * - **Edges** are `lineColor`, as flowchart's are; they do not go by depth.
 * - **The collapsed marker** of a folded row is `clusterBorder`, as a collapsed subgraph's dots
 *   are (D154), where that reads on `jsonBoxBkg`, else `jsonSummaryColor` (D832). Both clear
 *   `contrast()`'s AA bar, so the marker always reaches WCAG 3:1 for non-text.
 * - **Text colours** are redux-color's (D795) wherever they read on the box: `contrast()` keeps
 *   each one that meets AA on `jsonBoxBkg` and takes `textColor` where it does not (classic's
 *   forest and default, for one). The `dark` rules give every dark theme lighter hues of its own
 *   (#1529); a spec holds every theme to 4.5:1.
 */
import type { DiagramThemeTable } from '@mermaid-js/core/theme';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';

export const theme: DiagramThemeTable = {
  vars: THEME_VARIABLE_TABLE,
  rules: {
    light: {
      jsonHeaderBkg0: 'slot(bkgColorArray, 0, clusterBkg)',
      jsonHeaderBkg1: 'slot(bkgColorArray, 1, clusterBkg)',
      jsonHeaderBkg2: 'slot(bkgColorArray, 2, clusterBkg)',
      jsonHeaderBkg3: 'slot(bkgColorArray, 3, clusterBkg)',
      jsonHeaderBkg4: 'slot(bkgColorArray, 4, clusterBkg)',
      jsonHeaderBkg5: 'slot(bkgColorArray, 5, clusterBkg)',
      jsonHeaderBkg6: 'slot(bkgColorArray, 6, clusterBkg)',
      jsonHeaderBkg7: 'slot(bkgColorArray, 7, clusterBkg)',
      jsonHeaderBkg8: 'slot(bkgColorArray, 8, clusterBkg)',
      jsonHeaderBkg9: 'slot(bkgColorArray, 9, clusterBkg)',
      jsonHeaderBkg10: 'slot(bkgColorArray, 10, clusterBkg)',
      jsonHeaderBkg11: 'slot(bkgColorArray, 11, clusterBkg)',
      jsonBorder0: 'slot(borderColorArray, 0, primaryBorderColor)',
      jsonBorder1: 'slot(borderColorArray, 1, primaryBorderColor)',
      jsonBorder2: 'slot(borderColorArray, 2, primaryBorderColor)',
      jsonBorder3: 'slot(borderColorArray, 3, primaryBorderColor)',
      jsonBorder4: 'slot(borderColorArray, 4, primaryBorderColor)',
      jsonBorder5: 'slot(borderColorArray, 5, primaryBorderColor)',
      jsonBorder6: 'slot(borderColorArray, 6, primaryBorderColor)',
      jsonBorder7: 'slot(borderColorArray, 7, primaryBorderColor)',
      jsonBorder8: 'slot(borderColorArray, 8, primaryBorderColor)',
      jsonBorder9: 'slot(borderColorArray, 9, primaryBorderColor)',
      jsonBorder10: 'slot(borderColorArray, 10, primaryBorderColor)',
      jsonBorder11: 'slot(borderColorArray, 11, primaryBorderColor)',
      // The header text, on every depth's header fill; a spec holds it to 4.5:1 there (D837).
      jsonHeaderTextColor: 'primaryTextColor',
      jsonBoxBkg: 'mainBkg',
      jsonRowSeparator: 'mix(jsonBoxBkg, primaryBorderColor, 12%)',
      jsonKeyColor: 'contrast(jsonBoxBkg, #4b48c9, textColor)',
      jsonStringColor: 'primaryTextColor',
      jsonNumberColor: 'contrast(jsonBoxBkg, #b4530a, textColor)',
      jsonBooleanColor: 'contrast(jsonBoxBkg, #0b7a5c, textColor)',
      jsonNullColor: 'contrast(jsonBoxBkg, #6b6880, textColor)',
      jsonSummaryColor: 'contrast(jsonBoxBkg, #5c5a72, textColor)',
      jsonSwatchBorder: 'primaryBorderColor',
      jsonEdgeColor: 'lineColor',
      // A folded row's three dots: the collapsed subgraph's colour (D154, D795) where it reads on
      // the box, else the summary ink, which the themes hold to AA (D832).
      jsonCollapsedColor: 'contrast(jsonBoxBkg, clusterBorder, jsonSummaryColor)',
    },
    // Under a dark theme the value colours are Tailwind-300 (the light ones are 700 and darker).
    // `contrast()` still keeps each only where it reads on `jsonBoxBkg`.
    dark: {
      jsonKeyColor: 'contrast(jsonBoxBkg, #a5b4fc, textColor)',
      jsonNumberColor: 'contrast(jsonBoxBkg, #fdba74, textColor)',
      jsonBooleanColor: 'contrast(jsonBoxBkg, #5eead4, textColor)',
      jsonNullColor: 'contrast(jsonBoxBkg, #a8a5be, textColor)',
      jsonSummaryColor: 'contrast(jsonBoxBkg, #b4b2c6, textColor)',
    },
  },
  families: {
    // D909: the rows sit on the page's colour, so only a header is filled. The other themes
    // draw them on the node fill, which there is the page's colour or close to it.
    indigo: { rules: { jsonBoxBkg: 'background' } },
  },
};
