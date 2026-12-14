import type { DiagramThemeTable } from '@mermaid-js/core/theme';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';

/** Classic geometry: 3 px participant box corner and no icon glyph band. */
const CLASSIC = {
  zenumlActorRadius: 3,
  zenumlGlyphBand: 0,
};

/** Redux / neo geometry: 6 px participant box corner and 44 px icon glyph band. */
const REDUX = {
  zenumlActorRadius: 6,
  zenumlGlyphBand: 44,
};

/**
 * ZenUML's theme table (`DiagramPlugin.theme`, D331): participant, lifeline, message, activation,
 * fragment, divider and starter colours, plus family geometry. Keyed only by shared variables
 * and theme traits (`classic`, `redux`, `neo`, `dark`), never by theme name (D152).
 */
export const theme: DiagramThemeTable = {
  vars: THEME_VARIABLE_TABLE,
  rules: {
    light: {
      zenumlActorTextColor: 'inline(scaleLabelColor)',
      zenumlLifelineColor: 'actorBorder',
      zenumlMessageColor: 'inline(linkInkColor)',
      zenumlMessageTextColor: 'inline(linkInkColor)',
      zenumlActivationBkg: 'inline(mutedBkg)',
      zenumlActivationBorder: 'inline(mutedBorder)',
      zenumlFragmentBkg: 'actorBkg',
      zenumlFragmentBorder: 'inline(frameBorder, actorBorder)',
      zenumlFragmentTextColor: 'zenumlActorTextColor',
      zenumlDividerBkg: 'clusterBkg',
      zenumlDividerBorder: 'clusterBorder',
      zenumlStarterColor: 'lineColor',
    },
  },
  families: {
    classic: {
      tokens: CLASSIC,
      dark: { rules: { zenumlActivationBkg: 'lightenHsl(mainBkg, 16%)' } },
    },
    redux: {
      tokens: REDUX,
      dark: { values: { zenumlMessageColor: '#ffffff' } },
    },
    indigo: { fallback: 'redux' },
    neo: {
      tokens: REDUX,
    },
  },
};
