/**
 * `dark`: the dark counterpart of the default theme (D909), and what `theme: 'auto'` uses under
 * `prefers-color-scheme: dark`. It is `redux-dark-color` on a navy canvas, with an indigo box
 * and light text and lines. The item colours are `redux-dark-color`'s, unchanged. Its family is
 * `indigo`, as `default`'s.
 */
import type { ThemeSpec } from '../spec.ts';
import { paletteSlots } from './palettes.ts';
import { DEFAULT_FONT_FAMILY } from '../../text/fonts.ts';
import reduxDarkColor from './redux-dark-color.ts';

const INK = '#e8e9f7';
const BORDER = '#8a8ff5';

const theme: ThemeSpec = {
  ...reduxDarkColor,
  name: 'dark',
  family: 'indigo',
  // The redux font is not inherited: this theme draws in the default stack (D914).
  base: {
    ...reduxDarkColor.base,
    fontFamily: DEFAULT_FONT_FAMILY,
    background: '#13141f',
    primaryTextColor: INK,
    lineColor: INK,
  },
  palettes: {
    ...reduxDarkColor.palettes,
    // The chart series (D909): a soft indigo for the first, which is the bars of most charts,
    // then the item colours from their orange on, which is most often a line over the bars.
    plotColorArray: ['#7175cf', ...paletteSlots((i) => `borderColorArray${(i + 2) % 12}`)],
  },
  // The tips of a diamond are rounded by 4 px (D909).
  tokens: { ...reduxDarkColor.tokens, diamondRadius: 4 },
  values: {
    ...reduxDarkColor.values,
    primaryBorderColor: BORDER,
    nodeBorder: BORDER,
    mainBkg: '#23254a',
    textColor: INK,
    nodeTextColor: INK,
    titleColor: INK,
  },
};

export default theme;
