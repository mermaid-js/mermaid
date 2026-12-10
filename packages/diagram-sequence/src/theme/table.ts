import type { DiagramThemeTable } from '@mermaid-js/core/theme';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';

/**
 * v12 `look: neo` (#194): the participant box corner (`svgDraw.js`); the glyph band of
 * `actorBands.ts` (`GLYPH_BAND_HEIGHT`), which also turns on its band model; the 3 px a message
 * stops short of its target (`sequenceRenderer.ts` `buildMessageModel`); the 15 px taller
 * fragment label tab (`svgDraw.js` `drawLoop`); the 30 px added below a diagram with
 * participants (`sequenceRenderer.ts` viewBox).
 */
const NEO = {
  actorRadius: 6,
  actorGlyphBand: 44,
  messageEndGap: 3,
  labelBoxExtraHeight: 15,
  actorFooterPadding: 30,
};

/** v12 classic: corner 3, no glyph band (per-shape symbols), and none of the neo extras. */
const CLASSIC = {
  actorRadius: 3,
  actorGlyphBand: 0,
  messageEndGap: 0,
  labelBoxExtraHeight: 0,
  actorFooterPadding: 0,
};

/**
 * v12 theme-neo.js, theme-redux.js and theme-redux-color.js fill a colourless `rect` with the
 * background darkened 4 (khroma, HSL lightness); their dark themes keep theme-base's
 * `tertiaryColor`.
 */
const REDUX_RECT = 'darkenHsl(background, 4%)';

/**
 * Sequence's theme table (`DiagramPlugin.theme`, D331, spec #414 T2): its participant, message
 * and fragment colours, and its geometry by family.
 */
export const theme: DiagramThemeTable = {
  vars: THEME_VARIABLE_TABLE,
  // As v12 `theme-base.js` derives them. Where themes of one family write a colour differently,
  // it reads a shared input as each theme wrote it (`inline()`, D332), byte for byte.
  rules: {
    light: {
      // v12's label ink, which v12 derives `scaleLabelColor` from.
      actorTextColor: 'inline(scaleLabelColor)',
      actorLineColor: 'actorBorder',
      signalColor: 'inline(linkInkColor)',
      signalTextColor: 'inline(linkInkColor)',
      labelBoxBkgColor: 'actorBkg',
      // The fragment tab: the participant border unless the theme writes a frame border.
      labelBoxBorderColor: 'inline(frameBorder, actorBorder)',
      labelTextColor: 'actorTextColor',
      loopTextColor: 'actorTextColor',
      activationBkgColor: 'inline(mutedBkg)',
      activationBorderColor: 'inline(mutedBorder)',
      // Drawn in a circle filled with `lineColor`.
      sequenceNumberColor: 'inline(lineTextColor)',
      // A `rect` block with no colour (v12 theme-base and the classic themes): the tertiary
      // item fill, which `default` pins where v12 keeps it under a tertiaryColor override (D656).
      rectBkgColor: 'canvasItemBkg3',
    },
  },
  families: {
    // v12 theme-dark.js fills an activation with `secondBkg`, `lighten(mainBkg, 16)`, so it
    // follows an author's `mainBkg` and not `secondaryColor` (D656), as `dark`'s notes do.
    classic: {
      tokens: CLASSIC,
      dark: { rules: { activationBkgColor: 'lightenHsl(mainBkg, 16%)' } },
    },
    // v12 theme-redux-dark*.js draw messages in white, their text in the text ink.
    redux: {
      tokens: NEO,
      rules: { rectBkgColor: REDUX_RECT },
      dark: { rules: { rectBkgColor: 'tertiaryColor' }, values: { signalColor: '#ffffff' } },
    },
    // The redux geometry, without redux's dark message colour.
    neo: {
      tokens: NEO,
      rules: { rectBkgColor: REDUX_RECT },
      dark: { rules: { rectBkgColor: 'tertiaryColor' } },
    },
    // v13 default light and dark themes (D907): redux geometry, muted signal/label inks, soft
    // lifelines and clusterBkg for colourless rect blocks.
    default: {
      tokens: NEO,
      rules: {
        signalColor: 'inline(mutedTextColor)',
        signalTextColor: 'textColor',
        labelTextColor: 'inline(mutedTextColor)',
        loopTextColor: 'inline(mutedTextColor)',
        rectBkgColor: 'clusterBkg',
      },
      values: { actorLineColor: '#c3c6dc' },
      dark: { values: { actorLineColor: '#3d405c' } },
    },
  },
};
