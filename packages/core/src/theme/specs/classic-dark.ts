/**
 * `classic-dark`: v12's `dark` (`theme-dark.js`). v13 names it `classic-dark`, because `dark` is
 * the dark counterpart of the new default theme (D909).
 */
import type { ThemeSpec } from '../spec.ts';
import { DEFAULT_FONT_FAMILY } from '../../text/fonts.ts';
import { INVERTED_SCALE, paletteSlots, series, SERIES_TINTS } from './palettes.ts';
import { classicGitLabels, darkModeLabels, fixedGit, gitLabelRules } from './scales.ts';
import { CLASSIC_ARROWHEADS, CLASSIC_PADDING } from './classic-geometry.ts';

const theme: ThemeSpec = {
  name: 'classic-dark',
  dark: true,
  family: 'classic',
  base: {
    primaryColor: '#1f2020',
    secondaryColor: '#474949',
    tertiaryColor: '#201f1f',
    background: '#333333',
    primaryTextColor: '#e0dfdf',
    lineColor: '#d3d3d3',
    fontFamily: DEFAULT_FONT_FAMILY,
    fontSize: '16px',
  },
  tokens: {
    strokeWidth: 1,
    clusterStrokeWidth: 1,
    radius: 5,
    fontWeight: 'normal',
    spacing1: 4,
    spacing2: 8,
    spacing3: 16,
    ...CLASSIC_ARROWHEADS,
    ...CLASSIC_PADDING,
    useGradient: false,
  },
  rules: {
    ...gitLabelRules('invert(lightenHsl(#1f2020, 16%))', '#cccccc'),
    // v12 theme-dark.js updateColors: secondBkg = lighten(mainBkg, 16), the note and cluster
    // fill, so an author's mainBkg moves them (#474949 from its own).
    noteBkgColor: 'lightenHsl(mainBkg, 16%)',
    clusterBkg: 'lightenHsl(mainBkg, 16%)',
  },
  values: {
    // v12 theme-dark.js sets these in its constructor and never recomputes them, so no base
    // colour moves them (#773, #798): the node fill, the borders, the tertiary ink and the link
    // (its lightgrey). Not the arrowhead: v12's `.marker` draws it in lineColor (D575).
    mainBkg: '#1f2020',
    // v12's constructor line colour (`guideLineColor` in vocabulary.ts).
    guideLineColor: '#d3d3d3',
    border1: '#cccccc',
    primaryBorderColor: '#cccccc',
    secondaryBorderColor: '#2f2f2f',
    tertiaryBorderColor: '#060606',
    tertiaryTextColor: '#dfe0e0',
    defaultLinkColor: '#d3d3d3',
    // v12 titles and legends: `mainContrastColor`.
    headingTextColor: 'lightgrey',
    nestedBkg: '#555555', // v12 `altBackground` (#192)
    // v12 theme-dark.js: mainContrastColor (lightgrey) for labels and links
    scaleLabelColor: '#d3d3d3', // v12: `labelTextColor` (D334)
    linkInkColor: '#d3d3d3',
    mutedBorder: '#cccccc',
    lineTextColor: '#000000',
    textColor: '#cccccc',
    nodeBorder: '#cccccc',
    clusterBorder: '#ffffff40',
    titleColor: '#f9fffe',
    // v12 has #585858, which is 4.45:1 under #ccc text; a shade darker meets AA.
    border2: '#ffffff40',
    noteBorderColor: '#2f2f2f',
    errorTextColor: '#dddddd',
    // v12 theme-dark sets the ER rows in its constructor, from its own mainBkg #1f2020, so they
    // never follow an override: khroma lighten(#1f2020, 5) and darken(#1f2020, 10) (D117).
    rowBkg: '#2c2d2d',
    rowAltBkg: '#060606',
    // v12 theme-dark.js keeps its constructor lineColor (lightgrey) where wardley, cynefin,
    // requirement and event modelling draw lines, so a lineColor override does not move them
    // (D656). Its background, text ink and fill follow their base colours there.
    canvasLineColor: '#d3d3d3',
  },
  // v12 theme-dark.js: fixed colours after slot 0, which is primaryColor.
  palettes: {
    plotColorArray: series(
      '#3498db #2ecc71 #e74c3c #f1c40f #bdc3c7 #ffffff #34495e #9b59b6 #1abc9c #e67e22'
    ),
    cScale: [
      'primaryColor',
      '#0b0000',
      '#4d1037',
      '#3f5258',
      '#4f2f1b',
      '#6e0a0a',
      '#3b0048',
      '#995a01',
      '#154706',
      '#161722',
      '#00296f',
      '#01629c',
    ],
    cScaleInv: INVERTED_SCALE,
    // v12 theme-dark.js: series colour `i` is `cScale<i>`, so slot 0 is `cScale1`; v12 leaves the
    // twelfth unset and v13 gives it `cScale0`, as `neutral` has (D228). They read `cScale`, so
    // they follow an author's override (D334). Then the tints, which v12 recomputes from the
    // base colours (`SERIES_TINTS`, D656).
    seriesColorArray: [...paletteSlots((i) => `cScale${(i + 1) % 12}`), ...series(SERIES_TINTS)],
    // v12 sets labelTextColor to its mainContrastColor (lightgrey) before the labels.
    cScaleLabel: paletteSlots(() => 'scaleLabelColor'),
    // v12 theme-dark.js: lighten(pie<n+1>) by 20 (10 in slots 5 and 6), slot 0 from
    // secondaryColor, whatever darkMode is; it never reads git<n> before inverting. v12's
    // `pie<i>` is `cScale<i>` here; the shared palette reads `cScale<i>`, never pie's (D334).
    ...fixedGit([
      'lightenHsl(ifSet(secondaryColor, lightenHsl(#1f2020, 16%)), 20%)',
      'lightenHsl(cScale2, 20%)',
      'lightenHsl(cScale3, 20%)',
      'lightenHsl(cScale4, 20%)',
      'lightenHsl(cScale5, 20%)',
      'lightenHsl(cScale6, 10%)',
      'lightenHsl(cScale7, 10%)',
      'lightenHsl(cScale8, 20%)',
    ]),
    gitBranchLabel: classicGitLabels('#d3d3d3'),
  },
  darkModePalettes: { cScaleLabel: darkModeLabels() },
};

export default theme;
