import type { DiagramThemeTable } from '@mermaid-js/core/theme';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';

const geometry = { zenumlActorRadius: 3.5, zenumlGlyphBand: 24, zenumlActorStrokeWidth: 1 };
/**
 * ZenUML's theme table (`DiagramPlugin.theme`, D331): participant, lifeline, message, activation,
 * fragment, divider and starter colours, plus family geometry. Keyed only by shared variables
 * and theme traits (`classic`, `redux`, `neo`, `dark`), never by theme name (D152).
 */
export const theme: DiagramThemeTable = {
  vars: THEME_VARIABLE_TABLE,
  rules: {
    light: {
      zenumlFrameBkg: 'background',
      zenumlFrameBorder: 'inline(frameBorder, actorBorder)',
      zenumlActorBkg: 'actorBkg',
      zenumlActorBorder: 'actorBorder',
      zenumlFontFamily: 'fontFamily',
      zenumlSequenceColor: 'inline(linkInkColor)',
      zenumlCommentColor: 'inline(linkInkColor)',
      zenumlDividerTextColor: 'inline(scaleLabelColor)',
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
    classic: { tokens: geometry },
    redux: { tokens: geometry },
    indigo: { fallback: 'redux' },
    neo: { tokens: geometry },
  },
};
