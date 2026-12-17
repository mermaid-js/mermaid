/**
 * #227: v13's `neo-dark` against the expected values (D658): v12 12.2.0's resolved
 * `getThemeVariables()` for `theme: 'neo-dark'` as printed from v12, with v13's value where a
 * decision made v13 differ. Every variable in the v13 vocabulary and every palette is compared.
 *
 * The decisions: D183 (neo-dark is a proper dark theme: dark derivation, stroke width 2 and AA);
 * D181 (the shadow in the syntax `checkFilter` accepts, and with D152 the redux family's look
 * geometry as tokens); D152 (ER rows and marker in the entity fill); D189 (`altBackground` shows
 * the lines); D227 (classic timeline boxes); D231 (`quadrantPointFill` is `textColor`); D245
 * (`faceColor` is v12's `.face` fallback); D266 (classic gitGraph geometry with the node colours);
 * D288 (mindmap paint as variables); D333(a) (`pie5` derives from the hex colour); D333(b) and
 * D749 (xychart's data labels read on the bars and outside them); D435 and D541 (the requirement
 * box in `mainBkg` at `strokeWidth`); D574 (`critTextColor`); D628, D713 and D715 (edge label
 * tags on the theme background, in ink that reads there); D638 (`compositeTitleColor` is
 * `titleColor`); D889 and D730 (gantt's bands show); D895 (one font stack, Arimo first); D903
 * (`embedBkg`); D909 (the default family's variables, off here); #799 (ER row inks).
 *
 * A colour neo-dark leaves unset reads `currentColor`: D909's default-family variables, the
 * `actor<n>` and `tagBorder` only an author sets (D249, D267), and gitGraph's inks (D266).
 */
import {
  DARK_RULES,
  NUMBERED_PALETTES,
  PALETTE_LIMITS,
  PALETTE_VARIABLES,
  contrastRatio,
  loadTheme,
  type Rgba,
} from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { D332_INPUTS, VOCABULARY, everyTable } from './diagram-themes.ts';
import { hex } from './hex.ts';
import { sameAsV12, v12Palette, v13Value } from './neo-compare.ts';
import { v12Table, type V12Table } from './v12-calls.ts';

/**
 * The expected values (D658) of the theme variables this spec reads, per theme, each value with no
 * override and the overrides that change it (D654’s form): v12 12.2.0's resolved
 * `getConfig().themeVariables` as printed from v12 (#1613, D863), with v13's value where a decision
 * made v13 differ.
 */
const V12_VARS: V12Table = {
  overrides: [],
  themes: {
    'neo-dark': {
      fontFamily: 'Arimo, Arial, "Liberation Sans", Helvetica, sans-serif',
      radius: 3,
      strokeWidth: 2,
      darkMode: undefined,
      primaryColor: '#1f2020',
      secondaryColor: 'hsl(180, 1.5873015873%, 28.3529411765%)',
      tertiaryColor: 'hsl(20, 1.5873015873%, 12.3529411765%)',
      background: '#333',
      primaryTextColor: '#e0dfdf',
      lineColor: '#cccccc',
      fontSize: '14px',
      primaryBorderColor: '#cccccc',
      secondaryBorderColor: '#6c6d6d',
      tertiaryBorderColor: '#4d4c4c',
      secondaryTextColor: '#b9b7b7',
      tertiaryTextColor: 'rgb(222.9999999999, 223.6666666666, 223.9999999999)',
      textColor: '#ccc',
      mainBkg: '#2a2020',
      nodeBorder: '#ccc',
      nodeTextColor: '#e0dfdf',
      clusterBkg: 'hsl(20, 1.5873015873%, 12.3529411765%)',
      clusterBorder: '#4d4c4c',
      titleColor: 'rgb(222.9999999999, 223.6666666666, 223.9999999999)',
      edgeLabelBackground: '#333333',
      arrowheadColor: '#cccccc',
      defaultLinkColor: '#cccccc',
      border1: '#ccc',
      border2: 'rgba(255, 255, 255, 0.25)',
      noteBkgColor: '#fff5ad',
      noteTextColor: '#333',
      noteBorderColor: '#fff8c6',
      errorBkgColor: 'hsl(20, 1.5873015873%, 12.3529411765%)',
      errorTextColor: 'rgb(222.9999999999, 223.6666666666, 223.9999999999)',
      fontWeight: 'normal',
      dropShadow: 'drop-shadow(1px 2px 2px rgb(185 185 185 / 0.2))',
      scaleLabelColor: '#e0dfdf',
      actorBkg: '#2a2020',
      actorBorder: '#cccccc',
      useGradient: true,
      gradientStart: '#0042eb',
      gradientStop: '#eb0042',
      classText: '#ccc',
      sectionBkgColor: '#000000',
      altSectionBkgColor: 'white',
      sectionBkgColor2: '#000000',
      excludeBkgColor: '#eeeeee',
      gridColor: 'lightgrey',
      todayLineColor: 'red',
      vertLineColor: '#cccccc',
      taskBkgColor: '#1f2020',
      taskBorderColor: '#cccccc',
      activeTaskBkgColor: 'hsl(180, 1.5873015873%, 35.3529411765%)',
      activeTaskBorderColor: '#1f2020',
      doneTaskBkgColor: 'hsl(0, 13.5135135135%, 30.5098039216%)',
      doneTaskBorderColor: 'grey',
      critBkgColor: 'red',
      critBorderColor: '#ff8888',
      taskTextColor: '#ccc',
      taskTextOutsideColor: '#ccc',
      taskTextDarkColor: '#ccc',
      commitLabelColor: 'rgb(183.8476190475, 181.5523809523, 181.5523809523)',
      commitLabelBackground: 'hsl(180, 1.5873015873%, 28.3529411765%)',
      commitLabelFontSize: '10px',
      tagLabelColor: '#e0dfdf',
      tagLabelBackground: '#1f2020',
      tagLabelBorder: '#cccccc',
      tagLabelFontSize: '10px',
      fillType0: '#1f2020',
      fillType1: 'hsl(180, 1.5873015873%, 28.3529411765%)',
      fillType2: 'hsl(244, 1.5873015873%, 12.3529411765%)',
      fillType3: 'hsl(244, 1.5873015873%, 28.3529411765%)',
      fillType4: 'hsl(116, 1.5873015873%, 12.3529411765%)',
      fillType5: 'hsl(116, 1.5873015873%, 28.3529411765%)',
      fillType6: 'hsl(308, 1.5873015873%, 12.3529411765%)',
      fillType7: 'hsl(308, 1.5873015873%, 28.3529411765%)',
      pie1: '#1f2020',
      pie2: 'hsl(180, 1.5873015873%, 28.3529411765%)',
      pie3: 'hsl(20, 1.5873015873%, 12.3529411765%)',
      pie4: 'hsl(180, 1.5873015873%, 2.3529411765%)',
      pie5: '#2e2f2f',
      pie6: 'hsl(20, 1.5873015873%, 2.3529411765%)',
      pie7: 'hsl(240, 1.5873015873%, 2.3529411765%)',
      pie8: 'hsl(120, 1.5873015873%, 2.3529411765%)',
      pie9: 'hsl(300, 1.5873015873%, 12.3529411765%)',
      pie10: 'hsl(240, 1.5873015873%, 0%)',
      pie11: 'hsl(120, 1.5873015873%, 0%)',
      pie12: 'hsl(300, 1.5873015873%, 2.3529411765%)',
      pieTitleTextSize: '25px',
      pieTitleTextColor: '#ccc',
      pieSectionTextSize: '17px',
      pieSectionTextColor: '#ccc',
      pieLegendTextSize: '17px',
      pieLegendTextColor: '#ccc',
      pieStrokeColor: 'black',
      pieStrokeWidth: '2px',
      pieOuterStrokeColor: 'black',
      pieOuterStrokeWidth: '2px',
      pieOpacity: '0.7',
      quadrant1Fill: '#1f2020',
      quadrant2Fill: '#242525',
      quadrant3Fill: '#292a2a',
      quadrant4Fill: '#2e2f2f',
      quadrant1TextFill: '#e0dfdf',
      quadrant2TextFill: '#dbdada',
      quadrant3TextFill: '#d6d5d5',
      quadrant4TextFill: '#d1d0d0',
      quadrantPointFill: '#cccccc',
      quadrantPointTextFill: '#e0dfdf',
      quadrantXAxisTextFill: '#e0dfdf',
      quadrantYAxisTextFill: '#e0dfdf',
      quadrantInternalBorderStrokeFill: '#cccccc',
      quadrantExternalBorderStrokeFill: '#cccccc',
      quadrantTitleFill: '#e0dfdf',
      requirementBackground: '#2a2020',
      requirementBorderColor: '#cccccc',
      requirementBorderSize: 2,
      requirementTextColor: '#e0dfdf',
      relationLabelBackground: '#333333',
      relationColor: '#cccccc',
      relationLabelColor: '#cccccc',
      actorTextColor: '#e0dfdf',
      actorLineColor: '#cccccc',
      signalColor: '#ccc',
      signalTextColor: '#ccc',
      labelBoxBkgColor: '#2a2020',
      labelBoxBorderColor: '#cccccc',
      labelTextColor: '#e0dfdf',
      loopTextColor: '#e0dfdf',
      activationBkgColor: 'hsl(180, 1.5873015873%, 28.3529411765%)',
      activationBorderColor: 'hsl(180, 1.5873015873%, 18.3529411765%)',
      sequenceNumberColor: '#333333',
      rectBkgColor: 'hsl(20, 1.5873015873%, 12.3529411765%)',
      compositeBackground: '#333',
      compositeTitleBackground: '#2a2020',
      altBackground: '#404040',
      stateLabelColor: '#e0dfdf',
      stateBkg: '#2a2020',
      transitionColor: '#cccccc',
      transitionLabelColor: '#ccc',
      xyChart: {
        backgroundColor: '#333',
        titleColor: '#e0dfdf',
        dataLabelColor: '#131300',
        dataLabelOutsideColor: '#e0dfdf',
        legendTextColor: '#e0dfdf',
        xAxisTitleColor: '#e0dfdf',
        xAxisLabelColor: '#e0dfdf',
        xAxisTickColor: '#e0dfdf',
        xAxisLineColor: '#e0dfdf',
        yAxisTitleColor: '#e0dfdf',
        yAxisLabelColor: '#e0dfdf',
        yAxisTickColor: '#e0dfdf',
        yAxisLineColor: '#e0dfdf',
        plotColorPalette:
          '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
      },
      borderColorArray: undefined,
      bkgColorArray: undefined,
      cScale0: 'hsl(180, 1.5873015873%, 0%)',
      cScale1: 'hsl(180, 1.5873015873%, 3.3529411765%)',
      cScale2: 'hsl(20, 1.5873015873%, 0%)',
      cScale3: 'hsl(210, 1.5873015873%, 0%)',
      cScale4: 'hsl(240, 1.5873015873%, 0%)',
      cScale5: 'hsl(270, 1.5873015873%, 0%)',
      cScale6: 'hsl(300, 1.5873015873%, 0%)',
      cScale7: 'hsl(330, 1.5873015873%, 0%)',
      cScale8: 'hsl(30, 1.5873015873%, 75%)',
      cScale9: 'hsl(90, 1.5873015873%, 0%)',
      cScale10: 'hsl(120, 1.5873015873%, 0%)',
      cScale11: 'hsl(150, 1.5873015873%, 0%)',
      cScaleInv0: '#ffffff',
      cScaleInv1: 'rgb(246.5857142856, 246.3142857142, 246.3142857142)',
      cScaleInv2: '#ffffff',
      cScaleInv3: '#ffffff',
      cScaleInv4: '#ffffff',
      cScaleInv5: '#ffffff',
      cScaleInv6: '#ffffff',
      cScaleInv7: '#ffffff',
      cScaleInv8: 'rgb(62.7380952381, 63.75, 64.7619047619)',
      cScaleInv9: '#ffffff',
      cScaleInv10: '#ffffff',
      cScaleInv11: '#ffffff',
      cScaleLabel0: '#e0dfdf',
      cScaleLabel1: '#e0dfdf',
      cScaleLabel2: '#e0dfdf',
      cScaleLabel3: '#e0dfdf',
      cScaleLabel4: '#e0dfdf',
      cScaleLabel5: '#e0dfdf',
      cScaleLabel6: '#e0dfdf',
      cScaleLabel7: '#e0dfdf',
      cScaleLabel8: '#e0dfdf',
      cScaleLabel9: '#e0dfdf',
      cScaleLabel10: '#e0dfdf',
      cScaleLabel11: '#e0dfdf',
      git0: 'hsl(0, 100%, 27.1568627451%)',
      git1: 'hsl(321.6393442623, 65.5913978495%, 43.2352941176%)',
      git2: 'hsl(194.4, 16.5562913907%, 54.6078431373%)',
      git3: 'hsl(23.0769230769, 49.0566037736%, 45.7843137255%)',
      git4: 'hsl(0, 83.3333333333%, 48.5294117647%)',
      git5: 'hsl(289.1666666667, 100%, 39.1176470588%)',
      git6: 'hsl(35.1315789474, 98.7012987013%, 55.1960784314%)',
      git7: 'hsl(106.1538461538, 84.4155844156%, 40.0980392157%)',
      gitInv0: 'rgb(116.5, 255, 255)',
      gitInv1: 'rgb(72.4354838711, 217.0645161291, 124.5967741937)',
      gitInv2: 'rgb(134.9139072846, 105.7847682118, 96.5860927152)',
      gitInv3: 'rgb(80.9764150943, 151.4669811321, 195.5235849057)',
      gitInv4: 'rgb(28.1250000001, 234.375, 234.375)',
      gitInv5: 'rgb(91.5208333333, 255, 55.5000000001)',
      gitInv6: 'rgb(1.4837662338, 94.9610389609, 227.0162337661)',
      gitInv7: 'rgb(199.2272727271, 66.435064935, 239.0649350649)',
      gitBranchLabel0: '#e0dfdf',
      gitBranchLabel1: '#e0dfdf',
      gitBranchLabel2: '#e0dfdf',
      gitBranchLabel3: '#e0dfdf',
      gitBranchLabel4: '#e0dfdf',
      gitBranchLabel5: '#e0dfdf',
      gitBranchLabel6: '#e0dfdf',
      gitBranchLabel7: '#e0dfdf',
      // Variables v12 does not have: v13's values.
      stateCompositePalette: 'true',
      xyChartBarStrokeColor: '#cccccc',
      embedBkg: '#333333',
      faceColor: '#fff8dc',
      requirementEdgeLabelBackground: '#333333',
      requirementEdgeLabelColor: '#cccccc',
      classEdgeLabelBackground: '#333333',
      classEdgeLabelColor: '#cccccc',
      flowchartEdgeLabelBackground: '#333333',
      flowchartEdgeLabelColor: '#cccccc',
      stateEdgeLabelBackground: '#333333',
      stateEdgeLabelColor: '#cccccc',
      erEdgeLabelColor: '#cccccc',
      rowOdd: '#2a2020',
      rowEven: '#2a2020',
      erMarkerFill: '#2a2020',
      erRowOddTextColor: '#cccccc',
      erRowEvenTextColor: '#cccccc',
      critTextColor: '#cccccc',
      compositeTitleColor: '#dfe0e0',
      erEdgeLabelBackground: '#333333',
      clusterStrokeWidth: 1,
      spacing1: 4,
      spacing2: 8,
      spacing3: 16,
      arrowheadGap: 4,
      arrowheadLength: 10.5,
      arrowheadWidth: 12.78,
      circleArrowheadSize: 14,
      circleArrowheadGap: 3.15,
      crossArrowheadSize: 10.4,
      crossArrowheadGap: 2.96,
      crossArrowheadStrokeWidth: 2,
      nodePaddingX: 16,
      nodePaddingY: 12,
      stadiumPaddingX: 40,
      stadiumPaddingY: 24,
      hexagonPaddingX: 70,
      hexagonPaddingY: 32,
      hexagonSlant: 3.5,
      doubleCircleGap: 12,
      doubleCirclePadding: 16,
      circlePadding: 16,
      circleMinDiameter: 44,
      subroutinePaddingX: 28,
      subroutinePaddingY: 12,
      cylinderPaddingX: 24,
      cylinderPaddingY: 24,
      leanPaddingX: 30,
      leanPaddingY: 15,
      oddPaddingX: 42,
      oddPaddingY: 24,
      diamondRadius: 0,
      classMarkerStrokeWidth: 2,
      classFilledMarkerStrokeWidth: 0,
      extensionMarkerLength: 8,
      extensionMarkerGap: 8.25,
      compositionMarkerGap: 2.75,
      dependencyMarkerGap: 4,
      classTerminalFontSize: 11,
      erZeroOrMoreCircleOffset: 28,
      mindmapRootStrokeWidth: 2,
      pieLegendStrokeWidth: 1,
      relationStrokeWidth: 2,
      relationArrowScale: 0.8,
      actorRadius: 6,
      actorGlyphBand: 44,
      messageEndGap: 3,
      labelBoxExtraHeight: 15,
      actorFooterPadding: 30,
      stateChoiceRadius: 0,
      xyChartBarStrokeWidth: 0,
      xyChartLineWidth: 2,
      timelineRadius: 5,
      timelineLabelOffset: 7.5,
      timelineEventLabelShift: 0,
      timelineScaleColors: 'true',
      timelineTintedBoxes: 'false',
      timelineSlotFill0: '#2a2020',
      timelineSlotFill1: '#2a2020',
      timelineSlotFill2: '#2a2020',
      timelineSlotFill3: '#2a2020',
      timelineSlotFill4: '#2a2020',
      timelineSlotFill5: '#2a2020',
      timelineSlotFill6: '#2a2020',
      timelineSlotFill7: '#2a2020',
      timelineSlotFill8: '#2a2020',
      timelineSlotFill9: '#2a2020',
      timelineSlotFill10: '#2a2020',
      timelineSlotFill11: '#2a2020',
      timelineSlotBorder0: '#cccccc',
      timelineSlotBorder1: '#cccccc',
      timelineSlotBorder2: '#cccccc',
      timelineSlotBorder3: '#cccccc',
      timelineSlotBorder4: '#cccccc',
      timelineSlotBorder5: '#cccccc',
      timelineSlotBorder6: '#cccccc',
      timelineSlotBorder7: '#cccccc',
      timelineSlotBorder8: '#cccccc',
      timelineSlotBorder9: '#cccccc',
      timelineSlotBorder10: '#cccccc',
      timelineSlotBorder11: '#cccccc',
      mindmapRoundedNodes: 'false',
      mindmapOutlinedNodes: 'true',
      mindmapBorderEdges: 'true',
      mindmapTintedNodes: 'false',
      mindmapRootFontWeight: '400',
      mindmapSectionFill1: '#080909',
      mindmapSectionFill2: '#000000',
      mindmapSectionFill3: '#000000',
      mindmapSectionFill4: '#000000',
      mindmapSectionFill5: '#000000',
      mindmapSectionFill6: '#000000',
      mindmapSectionFill7: '#000000',
      mindmapSectionFill8: '#c0bfbe',
      mindmapSectionFill9: '#000000',
      mindmapSectionFill10: '#000000',
      mindmapSectionFill11: '#000000',
      mindmapSectionBorder1: '#080909',
      mindmapSectionBorder2: '#000000',
      mindmapSectionBorder3: '#000000',
      mindmapSectionBorder4: '#000000',
      mindmapSectionBorder5: '#000000',
      mindmapSectionBorder6: '#000000',
      mindmapSectionBorder7: '#000000',
      mindmapSectionBorder8: '#c0bfbe',
      mindmapSectionBorder9: '#000000',
      mindmapSectionBorder10: '#000000',
      mindmapSectionBorder11: '#000000',
      gitCherryPickInk: '#000000',
      gitCommitRadius: 10,
      gitLaneShift: 0,
      gitBranchLabelPaddingX: 0,
      gitBranchLabelPaddingY: 0,
      gitBranchLabelRadius: 4,
      gitBranchLabelShiftX: 0,
      gitBranchLabelOffsetY: 0,
      gitArrowWidth: 8,
      gitHighlightInnerSize: 12,
      gitMergeRadius: 6,
      gitReverseCrossSize: 5,
      gitCherryPickDotRadius: 2.75,
      gitNodeColors: 'true',
      gitPaletteColors: 'true',
      pieStroke1: 'currentColor',
      pieStroke2: 'currentColor',
      pieStroke3: 'currentColor',
      pieStroke4: 'currentColor',
      pieStroke5: 'currentColor',
      pieStroke6: 'currentColor',
      pieStroke7: 'currentColor',
      pieStroke8: 'currentColor',
      pieStroke9: 'currentColor',
      pieStroke10: 'currentColor',
      pieStroke11: 'currentColor',
      pieStroke12: 'currentColor',
      flowchartEmbedFrameBkg: 'currentColor',
      flowchartSymbolColor: 'currentColor',
      stateEmbedFrameBkg: 'currentColor',
      pieEmptyStrokeColor: 'currentColor',
      actor0: 'currentColor',
      actor1: 'currentColor',
      actor2: 'currentColor',
      actor3: 'currentColor',
      actor4: 'currentColor',
      actor5: 'currentColor',
      tagBorder: 'currentColor',
      gitInk: 'currentColor',
      gitTextInk: 'currentColor',
      gitBranchLabelBkg1: 'currentColor',
      gitBranchLabelBkg2: 'currentColor',
      gitBranchLabelBkg3: 'currentColor',
      gitBranchLabelBkg4: 'currentColor',
      gitBranchLabelBkg5: 'currentColor',
      gitBranchLabelBkg6: 'currentColor',
      gitBranchLabelBkg7: 'currentColor',
      commitLineColor: 'currentColor',
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

const OLD = v12Vars('neo-dark');
const spec = await loadTheme('neo-dark');
const neoDark = everyTable(spec, { cssVariables: false });
const neo = everyTable(await loadTheme('neo'), { cssVariables: false });

/** Owned by #223 (GAPS.md "Contracts"): compared like the rest once the vocabulary has them. */
const GRADIENT = ['useGradient', 'gradientStart', 'gradientStop'] as const;
const PENDING_GRADIENT = GRADIENT.filter((n) => !Object.hasOwn(VOCABULARY, n));

/** Geometry v12 takes from `look: neo`, not from a theme variable; v13 carries it as tokens. */
/**
 * Timeline's box variables (spec #291): v12 chose its timeline geometry and paint by a theme
 * name with `redux`, not by `look`, so `theme: neo` drew the classic values (D227).
 */
const TIMELINE = Object.keys(VOCABULARY).filter((n) => n.startsWith('timeline'));
/**
 * gitGraph's v13 variables (#374): v12 chose its gitGraph geometry by a theme name with `redux`
 * and its node colours by `NEO_COLOR_GEN_THEMES`, so `theme: neo` drew classic geometry with the
 * node colours (D266). `commitLineColor` is v12's, which no neo theme sets (`?? lineColor`).
 */
const GITGRAPH = [...Object.keys(VOCABULARY).filter((n) => n.startsWith('git')), 'commitLineColor'];

/**
 * The lengths v12 resolves as theme variables. Every other length and padding, timeline's and
 * gitGraph's apart, is look geometry.
 */
const V12_LENGTHS: readonly string[] = [
  'fontSize',
  'strokeWidth',
  'radius',
  'commitLabelFontSize',
  'tagLabelFontSize',
  'pieTitleTextSize',
  'pieSectionTextSize',
  'pieLegendTextSize',
  'pieStrokeWidth',
  'pieOuterStrokeWidth',
  'requirementBorderSize',
];

const LOOK_GEOMETRY = Object.entries(VOCABULARY)
  .filter(([, d]) => d.kind === 'length' || d.kind === 'padding')
  .filter(([name]) => !V12_LENGTHS.includes(name))
  .filter(([name]) => !TIMELINE.includes(name) && !GITGRAPH.includes(name))
  .map(([name]) => name);

/** v12 derived these with the light rules because it never set `darkMode` (D183). */
const DARK_DERIVED = [
  'secondaryBorderColor',
  'tertiaryBorderColor',
  'clusterBorder',
  'noteBorderColor',
] as const;

describe('neo-dark against the expected values (#227, D181, D183, D658)', () => {
  it('has the expected value of every variable and every palette', () => {
    const vocabulary = Object.keys(VOCABULARY).filter(
      (n) => !D332_INPUTS.includes(n) && !sameAsV12(OLD, neoDark, n)
    );
    const palettes = PALETTE_VARIABLES.filter((p) => !D332_INPUTS.includes(p)).filter(
      (p) =>
        JSON.stringify(v12Palette(OLD, p).map(hex)) !== JSON.stringify(neoDark.palette(p).map(hex))
    );
    expect([...vocabulary, ...palettes]).toEqual([]);
  });

  it('is a dark theme whose differing colours come from the shared dark rules (D183)', () => {
    expect(spec.dark).toBe(true);
    for (const name of DARK_DERIVED) {
      expect(Object.hasOwn(spec.values ?? {}, name), name).toBe(false);
      expect(Object.hasOwn(spec.rules ?? {}, name), name).toBe(false);
    }
    expect(DARK_RULES.secondaryBorderColor).toBe('mix(secondaryColor, white, 20%)');
    expect(neoDark.value('clusterBorder')).toBe(neoDark.value('tertiaryBorderColor'));
    // Edge labels sit on the background in every theme (D628).
    expect(neoDark.value('edgeLabelBackground')).toBe(neoDark.value('background'));
    expect(neoDark.value('erEdgeLabelBackground')).toBe(neoDark.value('background'));
  });

  it('meets AA with secondaryTextColor on secondaryColor (D183, R-THEME-9)', () => {
    const on = neoDark.rgba('secondaryColor') as Rgba;
    expect(contrastRatio(neoDark.rgba('secondaryTextColor') as Rgba, on)).toBeGreaterThanOrEqual(
      4.5
    );
  });

  it('keeps transitions visible on a nested composite body (D189)', () => {
    expect(hex(neoDark.value('altBackground'))).toBe('#404040');
    const lines = neoDark.rgba('lineColor') as Rgba;
    expect(contrastRatio(lines, neoDark.rgba('altBackground') as Rgba)).toBeGreaterThanOrEqual(3);
  });

  it('takes the neo tokens: stroke width 2, radius 3 (D181, D183)', () => {
    expect(neoDark.number('strokeWidth')).toBe(2);
    expect(neoDark.number('radius')).toBe(3);
    for (const name of LOOK_GEOMETRY)
      expect(v13Value(neoDark, name), name).toEqual(v13Value(neo, name));
  });

  it('gives the ER rows and marker what v12 neo draws (D152)', () => {
    expect(hex(neoDark.value('rowOdd'))).toBe(hex(OLD.mainBkg));
    expect(hex(neoDark.value('rowEven'))).toBe(hex(OLD.mainBkg));
    expect(hex(neoDark.value('erMarkerFill'))).toBe(hex(OLD.mainBkg));
  });

  it("has no per-subgraph palette (D181); its cScale palettes are v12 neo-dark's (D258)", () => {
    expect(neoDark.palette('borderColorArray')).toEqual([]);
    expect(neoDark.palette('bkgColorArray')).toEqual([]);
    for (const p of NUMBERED_PALETTES)
      expect(neoDark.palette(p), p).toHaveLength(PALETTE_LIMITS[p]);
  });

  // GAPS.md "Contracts": #223 owns the gradient vocabulary. Until it merges these are not v13
  // variables, so neo-dark cannot set them; afterwards the comparison above covers them.
  it.skipIf(PENDING_GRADIENT.length === 0)(
    'gradient variables, added once #223 merges: v12 neo-dark values',
    () => {
      expect(PENDING_GRADIENT).toEqual([...GRADIENT]);
      expect(GRADIENT.map((n) => OLD[n])).toEqual([true, '#0042eb', '#eb0042']);
    }
  );
});
