/**
 * #225: v13's `neo` against the expected values (D658): v12 12.2.0's resolved
 * `getThemeVariables()` for `theme: 'neo'` as printed from v12, with v13's value where a decision
 * made v13 differ. Every variable in the v13 vocabulary and every palette is compared.
 *
 * The decisions: D181 (the shadow in the syntax `checkFilter` accepts, and with D152 the redux
 * family's look geometry as tokens); D152 (ER rows and marker in the entity fill, and `border1`);
 * D227 (classic timeline boxes); D231 (`quadrantPointFill` is `textColor`); D245 (`faceColor` is
 * v12's `.face` fallback); D266 (classic gitGraph geometry with the node colours); D288 (mindmap
 * paint as variables); D331 (gantt's task fills derive from `primaryColor`); D333(b) and D749
 * (xychart's data labels take `primaryTextColor`); D435 and D541 (the requirement box in
 * `mainBkg`, `nodeBorder` and `strokeWidth`); D574 (`critTextColor`); D628, D713 and D715 (edge
 * label tags on the theme background, in ink that reads there); D638 (`compositeTitleColor` is
 * `titleColor`); D889, confirmed by D956, and D730 (gantt's bands show); D895 (one font stack, Arimo first); D903
 * (`embedBkg`); D909 (the default family's variables, off here); #799 (ER row inks).
 *
 * A colour neo leaves unset reads `currentColor`: D909's default-family variables, the
 * `actor<n>` and `tagBorder` only an author sets (D249, D267), and gitGraph's inks (D266).
 */
import {
  NUMBERED_PALETTES,
  PALETTE_LIMITS,
  PALETTE_VARIABLES,
  THEME_VARIABLES,
  loadTheme,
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
    neo: {
      fontFamily: 'Arimo, Arial, "Liberation Sans", Helvetica, sans-serif',
      radius: 3,
      primaryColor: '#cccccc',
      secondaryColor: 'hsl(-120, 0%, 80%)',
      tertiaryColor: '#ffffff',
      background: '#ffffff',
      primaryTextColor: '#333',
      lineColor: '#000000',
      fontSize: '14px',
      primaryBorderColor: 'hsl(0, 0%, 70%)',
      secondaryBorderColor: 'hsl(-120, 0%, 70%)',
      tertiaryBorderColor: 'hsl(0, 0%, 90%)',
      secondaryTextColor: '#333333',
      tertiaryTextColor: '#000000',
      textColor: '#333',
      mainBkg: '#ffffff',
      nodeBorder: '#000000',
      nodeTextColor: '#333',
      clusterBkg: '#ffffff',
      clusterBorder: 'hsl(0, 0%, 90%)',
      titleColor: '#000000',
      edgeLabelBackground: '#ffffff',
      arrowheadColor: '#000000',
      defaultLinkColor: '#000000',
      border2: 'hsl(0, 0%, 90%)',
      noteBkgColor: '#fff5ad',
      noteTextColor: '#333',
      noteBorderColor: 'hsl(52.6829268293, 60%, 73.9215686275%)',
      errorBkgColor: '#ffffff',
      errorTextColor: '#000000',
      strokeWidth: 2,
      fontWeight: 'normal',
      dropShadow: 'drop-shadow(0 1px 2px rgb(0 0 0 / 0.25))',
      scaleLabelColor: '#333',
      actorBkg: '#ffffff',
      actorBorder: 'hsl(0, 0%, 70%)',
      useGradient: true,
      gradientStart: '#0042eb',
      gradientStop: '#eb0042',
      classText: '#333',
      sectionBkgColor: '#8b8bf9',
      altSectionBkgColor: 'white',
      sectionBkgColor2: '#8b8bf9',
      excludeBkgColor: '#eeeeee',
      gridColor: 'lightgrey',
      todayLineColor: 'red',
      vertLineColor: 'hsl(0, 0%, 70%)',
      taskBkgColor: '#cccccc',
      taskBorderColor: 'hsl(0, 0%, 70%)',
      activeTaskBkgColor: 'hsl(240, 90%, 100%)',
      activeTaskBorderColor: '#cccccc',
      doneTaskBkgColor: 'lightgrey',
      doneTaskBorderColor: 'grey',
      critBkgColor: 'red',
      critBorderColor: '#ff8888',
      taskTextColor: '#333',
      taskTextOutsideColor: '#333',
      taskTextDarkColor: '#333',
      commitLabelColor: '#333333',
      commitLabelBackground: 'hsl(-120, 0%, 80%)',
      commitLabelFontSize: '10px',
      tagLabelColor: '#333',
      tagLabelBackground: '#cccccc',
      tagLabelBorder: 'hsl(0, 0%, 70%)',
      tagLabelFontSize: '10px',
      fillType0: '#ECECFE',
      fillType1: '#E9E9F1',
      fillType2: 'hsl(304, 90%, 96.0784313725%)',
      fillType3: 'hsl(304, 22.2222222222%, 92.9411764706%)',
      fillType4: 'hsl(176, 90%, 96.0784313725%)',
      fillType5: 'hsl(176, 22.2222222222%, 92.9411764706%)',
      fillType6: 'hsl(8, 90%, 96.0784313725%)',
      fillType7: 'hsl(8, 22.2222222222%, 92.9411764706%)',
      pie1: '#ECECFE',
      pie2: '#E9E9F1',
      pie3: 'hsl(60, 90%, 100%)',
      pie4: 'hsl(240, 90%, 86.0784313725%)',
      pie5: 'hsl(240, 22.2222222222%, 82.9411764706%)',
      pie6: 'hsl(60, 90%, 90%)',
      pie7: 'hsl(300, 90%, 86.0784313725%)',
      pie8: 'hsl(180, 90%, 86.0784313725%)',
      pie9: 'hsl(0, 90%, 96.0784313725%)',
      pie10: 'hsl(300, 90%, 76.0784313725%)',
      pie11: 'hsl(180, 90%, 76.0784313725%)',
      pie12: 'hsl(0, 90%, 86.0784313725%)',
      pieTitleTextSize: '25px',
      pieTitleTextColor: '#333',
      pieSectionTextSize: '17px',
      pieSectionTextColor: '#333',
      pieLegendTextSize: '17px',
      pieLegendTextColor: '#333',
      pieStrokeColor: 'black',
      pieStrokeWidth: '2px',
      pieOuterStrokeColor: 'black',
      pieOuterStrokeWidth: '2px',
      pieOpacity: '0.7',
      quadrant1Fill: '#ECECFE',
      quadrant2Fill: '#f1f1ff',
      quadrant3Fill: '#f6f6ff',
      quadrant4Fill: '#fbfbff',
      quadrant1TextFill: '#333',
      quadrant2TextFill: '#2e2e2e',
      quadrant3TextFill: '#292929',
      quadrant4TextFill: '#242424',
      quadrantPointFill: '#333333',
      quadrantPointTextFill: '#333',
      quadrantXAxisTextFill: '#333',
      quadrantYAxisTextFill: '#333',
      quadrantInternalBorderStrokeFill: 'hsl(0, 0%, 70%)',
      quadrantExternalBorderStrokeFill: 'hsl(0, 0%, 70%)',
      quadrantTitleFill: '#333',
      requirementBackground: '#ffffff',
      requirementBorderColor: '#000000',
      requirementBorderSize: 2,
      requirementTextColor: '#333',
      relationLabelBackground: '#ffffff',
      relationColor: '#000000',
      relationLabelColor: '#333',
      actorTextColor: '#333',
      actorLineColor: 'hsl(0, 0%, 70%)',
      signalColor: '#333',
      signalTextColor: '#333',
      labelBoxBkgColor: '#ffffff',
      labelBoxBorderColor: 'hsl(0, 0%, 70%)',
      labelTextColor: '#333',
      loopTextColor: '#333',
      activationBkgColor: 'hsl(-120, 0%, 80%)',
      activationBorderColor: 'hsl(-120, 0%, 70%)',
      sequenceNumberColor: '#ffffff',
      rectBkgColor: 'hsl(0, 0%, 96%)',
      compositeBackground: '#ffffff',
      compositeTitleBackground: '#ffffff',
      altBackground: '#f0f0f0',
      stateLabelColor: '#333',
      stateBkg: '#ffffff',
      transitionColor: '#000000',
      transitionLabelColor: '#333',
      xyChart: {
        backgroundColor: '#ffffff',
        titleColor: '#333',
        dataLabelColor: '#333333',
        dataLabelOutsideColor: '#333333',
        legendTextColor: '#333',
        xAxisTitleColor: '#333',
        xAxisLabelColor: '#333',
        xAxisTickColor: '#333',
        xAxisLineColor: '#333',
        yAxisTitleColor: '#333',
        yAxisLabelColor: '#333',
        yAxisTickColor: '#333',
        yAxisLineColor: '#333',
        plotColorPalette:
          '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
      },
      borderColorArray: undefined,
      bkgColorArray: undefined,
      cScale0: 'hsl(240, 90%, 71.0784313725%)',
      cScale1: 'hsl(240, 22.2222222222%, 67.9411764706%)',
      cScale2: 'hsl(60, 90%, 75%)',
      cScale3: 'hsl(270, 90%, 71.0784313725%)',
      cScale4: 'hsl(300, 90%, 71.0784313725%)',
      cScale5: 'hsl(330, 90%, 71.0784313725%)',
      cScale6: 'hsl(0, 90%, 71.0784313725%)',
      cScale7: 'hsl(30, 90%, 71.0784313725%)',
      cScale8: 'hsl(90, 90%, 75%)',
      cScale9: 'hsl(150, 90%, 71.0784313725%)',
      cScale10: 'hsl(180, 90%, 71.0784313725%)',
      cScale11: 'hsl(210, 90%, 71.0784313725%)',
      cScaleInv0: 'rgb(140.1250000002, 140.1250000002, 7.375)',
      cScaleInv1: 'rgb(99.9166666666, 99.9166666666, 63.5833333333)',
      cScaleInv2: 'rgb(6.375, 6.375, 121.125)',
      cScaleInv3: 'rgb(73.7500000001, 140.1250000002, 7.375)',
      cScaleInv4: 'rgb(7.375, 140.1250000002, 7.375)',
      cScaleInv5: 'rgb(7.375, 140.1250000002, 73.7500000001)',
      cScaleInv6: 'rgb(7.375, 140.1250000002, 140.1250000002)',
      cScaleInv7: 'rgb(7.375, 73.7500000001, 140.1250000002)',
      cScaleInv8: 'rgb(63.75, 6.375, 121.125)',
      cScaleInv9: 'rgb(140.1250000002, 7.375, 73.7500000001)',
      cScaleInv10: 'rgb(140.1250000002, 7.375, 7.375)',
      cScaleInv11: 'rgb(140.1250000002, 73.7500000001, 7.375)',
      cScaleLabel0: '#333',
      cScaleLabel1: '#333',
      cScaleLabel2: '#333',
      cScaleLabel3: '#333',
      cScaleLabel4: '#333',
      cScaleLabel5: '#333',
      cScaleLabel6: '#333',
      cScaleLabel7: '#333',
      cScaleLabel8: '#333',
      cScaleLabel9: '#333',
      cScaleLabel10: '#333',
      cScaleLabel11: '#333',
      git0: 'hsl(240, 90%, 71.0784313725%)',
      git1: 'hsl(240, 22.2222222222%, 67.9411764706%)',
      git2: 'hsl(60, 90%, 75%)',
      git3: 'hsl(210, 90%, 71.0784313725%)',
      git4: 'hsl(180, 90%, 71.0784313725%)',
      git5: 'hsl(150, 90%, 71.0784313725%)',
      git6: 'hsl(300, 90%, 71.0784313725%)',
      git7: 'hsl(0, 90%, 71.0784313725%)',
      gitInv0: 'rgb(140.1250000002, 140.1250000002, 7.375)',
      gitInv1: 'rgb(99.9166666666, 99.9166666666, 63.5833333333)',
      gitInv2: 'rgb(6.375, 6.375, 121.125)',
      gitInv3: 'rgb(140.1250000002, 73.7500000001, 7.375)',
      gitInv4: 'rgb(140.1250000002, 7.375, 7.375)',
      gitInv5: 'rgb(140.1250000002, 7.375, 73.7500000001)',
      gitInv6: 'rgb(7.375, 140.1250000002, 7.375)',
      gitInv7: 'rgb(7.375, 140.1250000002, 140.1250000002)',
      gitBranchLabel0: '#333',
      gitBranchLabel1: '#333',
      gitBranchLabel2: '#333',
      gitBranchLabel3: '#333',
      gitBranchLabel4: '#333',
      gitBranchLabel5: '#333',
      gitBranchLabel6: '#333',
      gitBranchLabel7: '#333',
      border1: '#b3b3b3',
      // Variables v12 does not have: v13's values.
      stateCompositePalette: 'true',
      xyChartBarStrokeColor: '#b3b3b3',
      embedBkg: '#ffffff',
      faceColor: '#fff8dc',
      rowOdd: '#ffffff',
      rowEven: '#ffffff',
      erMarkerFill: '#ffffff',
      erRowOddTextColor: '#333333',
      erRowEvenTextColor: '#333333',
      critTextColor: '#333333',
      compositeTitleColor: '#000000',
      erEdgeLabelBackground: '#ffffff',
      classEdgeLabelBackground: '#ffffff',
      classEdgeLabelColor: '#333333',
      flowchartEdgeLabelBackground: '#ffffff',
      flowchartEdgeLabelColor: '#333333',
      stateEdgeLabelBackground: '#ffffff',
      stateEdgeLabelColor: '#333333',
      erEdgeLabelColor: '#333333',
      requirementEdgeLabelBackground: '#ffffff',
      requirementEdgeLabelColor: '#333333',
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
      timelineSlotFill0: '#ffffff',
      timelineSlotFill1: '#ffffff',
      timelineSlotFill2: '#ffffff',
      timelineSlotFill3: '#ffffff',
      timelineSlotFill4: '#ffffff',
      timelineSlotFill5: '#ffffff',
      timelineSlotFill6: '#ffffff',
      timelineSlotFill7: '#ffffff',
      timelineSlotFill8: '#ffffff',
      timelineSlotFill9: '#ffffff',
      timelineSlotFill10: '#ffffff',
      timelineSlotFill11: '#ffffff',
      timelineSlotBorder0: '#000000',
      timelineSlotBorder1: '#000000',
      timelineSlotBorder2: '#000000',
      timelineSlotBorder3: '#000000',
      timelineSlotBorder4: '#000000',
      timelineSlotBorder5: '#000000',
      timelineSlotBorder6: '#000000',
      timelineSlotBorder7: '#000000',
      timelineSlotBorder8: '#000000',
      timelineSlotBorder9: '#000000',
      timelineSlotBorder10: '#000000',
      timelineSlotBorder11: '#000000',
      mindmapRoundedNodes: 'false',
      mindmapOutlinedNodes: 'true',
      mindmapBorderEdges: 'false',
      mindmapTintedNodes: 'false',
      mindmapRootFontWeight: '400',
      mindmapSectionFill1: '#9b9bbf',
      mindmapSectionFill2: '#f9f986',
      mindmapSectionFill3: '#b573f8',
      mindmapSectionFill4: '#f873f8',
      mindmapSectionFill5: '#f873b5',
      mindmapSectionFill6: '#f87373',
      mindmapSectionFill7: '#f8b573',
      mindmapSectionFill8: '#bff986',
      mindmapSectionFill9: '#73f8b5',
      mindmapSectionFill10: '#73f8f8',
      mindmapSectionFill11: '#73b5f8',
      mindmapSectionBorder1: '#9b9bbf',
      mindmapSectionBorder2: '#f9f986',
      mindmapSectionBorder3: '#b573f8',
      mindmapSectionBorder4: '#f873f8',
      mindmapSectionBorder5: '#f873b5',
      mindmapSectionBorder6: '#f87373',
      mindmapSectionBorder7: '#f8b573',
      mindmapSectionBorder8: '#bff986',
      mindmapSectionBorder9: '#73f8b5',
      mindmapSectionBorder10: '#73f8f8',
      mindmapSectionBorder11: '#73b5f8',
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
      gitCherryPickInk: 'currentColor',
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

const OLD = v12Vars('neo');
const neo = everyTable(await loadTheme('neo'), { cssVariables: false });
const redux = everyTable(await loadTheme('redux'), { cssVariables: false });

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

describe('neo against the expected values (#225, D181, D658)', () => {
  it('has the expected value of every variable and every palette', () => {
    const vocabulary = Object.keys(VOCABULARY).filter(
      (n) => !D332_INPUTS.includes(n) && !sameAsV12(OLD, neo, n)
    );
    const palettes = PALETTE_VARIABLES.filter((p) => !D332_INPUTS.includes(p)).filter(
      (p) => JSON.stringify(v12Palette(OLD, p).map(hex)) !== JSON.stringify(neo.palette(p).map(hex))
    );
    expect([...vocabulary, ...palettes]).toEqual([]);
  });

  it('takes the redux family look-neo geometry (D181)', () => {
    expect(LOOK_GEOMETRY.length).toBeGreaterThan(0);
    for (const name of LOOK_GEOMETRY)
      expect(v13Value(neo, name), name).toEqual(v13Value(redux, name));
  });

  it('takes the classic timeline values, as v12 theme neo drew (D227)', async () => {
    const classic = everyTable(await loadTheme('classic'), { cssVariables: false });
    // The four box variables of spec #291 and D909's `timelineTintedBoxes`, which only the
    // default theme's family turns on. Its 24 slot colours (`timelineSlot…`) are drawn only
    // there, and follow each theme's own colours.
    const boxes = TIMELINE.filter((n) => !n.startsWith('timelineSlot'));
    expect(boxes.length).toBe(5);
    expect(TIMELINE.length).toBe(29);
    for (const name of boxes) expect(v13Value(neo, name), name).toEqual(v13Value(classic, name));
  });

  it('takes classic gitGraph geometry with the node colours, as v12 theme neo drew (D266)', async () => {
    const classic = everyTable(await loadTheme('classic'), { cssVariables: false });
    for (const name of GITGRAPH.filter((n) => n.startsWith('git') && n !== 'gitNodeColors'))
      expect(v13Value(neo, name), name).toEqual(v13Value(classic, name));
    expect(neo.value('gitNodeColors')).toBe('true');
    expect(classic.value('gitNodeColors')).toBe('false');
    // Neither sets it: the renderer draws `lineColor`, as v12's `commitLineColor ?? lineColor`.
    expect(neo.value('commitLineColor')).toBe('currentColor');
  });

  it('gives the ER variables what v12 neo draws (D152)', () => {
    expect(hex(neo.value('rowOdd'))).toBe(hex(OLD.mainBkg));
    expect(hex(neo.value('rowEven'))).toBe(hex(OLD.mainBkg));
    expect(hex(neo.value('erMarkerFill'))).toBe(hex(OLD.mainBkg));
    // Edge labels sit on the background (D628).
    expect(neo.value('erEdgeLabelBackground')).toBe(neo.value('background'));
  });

  it('nothing reads border1 (D152)', () => {
    expect(THEME_VARIABLES.border1?.usedBy).toEqual([]);
  });

  it("has no per-subgraph palette (D181); its cScale palettes are v12 neo's (D258)", () => {
    expect(neo.palette('borderColorArray')).toEqual([]);
    expect(neo.palette('bkgColorArray')).toEqual([]);
    for (const p of NUMBERED_PALETTES) expect(neo.palette(p), p).toHaveLength(PALETTE_LIMITS[p]);
  });

  // GAPS.md "Contracts": #223 owns the gradient vocabulary. Until it merges these are not v13
  // variables, so neo cannot set them; afterwards the comparison above covers them.
  it.skipIf(PENDING_GRADIENT.length === 0)(
    'gradient variables, added once #223 merges: v12 neo values',
    () => {
      expect(PENDING_GRADIENT).toEqual([...GRADIENT]);
      expect(GRADIENT.map((n) => OLD[n])).toEqual([true, '#0042eb', '#eb0042']);
    }
  );
});
