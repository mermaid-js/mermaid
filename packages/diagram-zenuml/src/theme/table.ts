import type { DiagramThemeTable } from '@mermaid-js/core/theme';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';

const CORE_GEOMETRY = {
  zenumlActorRadius: 3.5,
  zenumlGlyphBand: 24,
  zenumlActorStrokeWidth: 1,
};

/** Diagram-specific values of ZenUML Core's default SVG palette, with a dark counterpart. */
const LIGHT = {
  zenumlFrameBkg: '#ffffff',
  zenumlFrameBorder: '#666666',
  zenumlActorBkg: '#ffffff',
  zenumlActorBorder: '#666666',
  zenumlActorTextColor: '#222222',
  zenumlLifelineColor: '#666666',
  zenumlMessageColor: '#000000',
  zenumlMessageTextColor: '#222222',
  zenumlActivationBkg: '#dedede',
  zenumlActivationBorder: '#666666',
  zenumlFragmentBkg: '#dedede',
  zenumlFragmentBorder: '#666666',
  zenumlFragmentTextColor: '#000000',
  zenumlDividerBkg: '#fff5ad',
  zenumlDividerBorder: '#aaaa33',
  zenumlDividerTextColor: '#333333',
  zenumlStarterColor: '#222222',
  zenumlCommentColor: '#333333',
  zenumlSequenceColor: '#6b7280',
};

const DARK = {
  zenumlFrameBkg: '#1f1f1f',
  zenumlFrameBorder: '#e1e1e1',
  zenumlActorBkg: '#1f1f1f',
  zenumlActorBorder: '#e1e1e1',
  zenumlActorTextColor: '#fbfbfb',
  zenumlLifelineColor: '#e1e1e1',
  zenumlMessageColor: '#ffffff',
  zenumlMessageTextColor: '#fbfbfb',
  zenumlActivationBkg: '#818181',
  zenumlActivationBorder: '#e1e1e1',
  zenumlFragmentBkg: '#1f1f1f',
  zenumlFragmentBorder: '#e1e1e1',
  zenumlFragmentTextColor: '#d4d4d4',
  zenumlDividerBkg: '#cfcfcf',
  zenumlDividerBorder: '#9f9f9f',
  zenumlDividerTextColor: '#000000',
  zenumlStarterColor: '#fbfbfb',
  zenumlCommentColor: '#d4d4d4',
  zenumlSequenceColor: '#ededed',
};

const family = {
  values: { ...LIGHT, zenumlFontFamily: '"IBM Plex Sans", Helvetica, Verdana, serif' },
  tokens: CORE_GEOMETRY,
  dark: { values: DARK },
};

export const theme: DiagramThemeTable = {
  vars: THEME_VARIABLE_TABLE,
  rules: { light: {} },
  families: { classic: family, redux: family, indigo: { fallback: 'redux' }, neo: family },
};
