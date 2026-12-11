/**
 * `default`: the default theme (D909). It is `redux-color` with an indigo box (pale indigo fill,
 * indigo border) and navy text and lines. The item colours (subgraphs, classes, series) are
 * `redux-color`'s, unchanged. Its family is `indigo`, so a diagram's theme table can give it
 * entries of its own over the `redux` ones.
 */
import type { ThemeSpec } from '../spec.ts';
import { paletteSlots } from './palettes.ts';
import { DEFAULT_FONT_FAMILY } from '../../text/fonts.ts';
import reduxColor from './redux-color.ts';

const INK = '#1f2240';

const theme: ThemeSpec = {
  ...reduxColor,
  name: 'default',
  family: 'indigo',
  // The redux font is not inherited: this theme draws in the default stack (D914).
  base: {
    ...reduxColor.base,
    fontFamily: DEFAULT_FONT_FAMILY,
    primaryTextColor: INK,
    lineColor: INK,
  },
  palettes: {
    ...reduxColor.palettes,
    // The chart series (D909): a soft indigo for the first, which is the bars of most charts,
    // then the item colours from their orange on, which is most often a line over the bars.
    plotColorArray: ['#c9cbf5', ...paletteSlots((i) => `borderColorArray${(i + 2) % 12}`)],
  },
  // The tips of a diamond are rounded by 4 px (D909).
  tokens: { ...reduxColor.tokens, diamondRadius: 4 },
  values: {
    ...reduxColor.values,
    primaryBorderColor: '#6a6fdc',
    mainBkg: '#f0f1fe',
  },
};

export default theme;
