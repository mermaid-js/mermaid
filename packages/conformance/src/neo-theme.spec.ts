/**
 * #225: v13's `neo` against v12 12.2.0's resolved `getThemeVariables()` for `theme: 'neo'`
 * (D151: v12 is the oracle). Every variable in the v13 vocabulary and every palette is
 * compared; each one that differs is in `DIFFERENCES` with the decision that makes it, and the
 * list has to match the differences found exactly, so none is unlisted and none is stale.
 */
import {
  NUMBERED_PALETTES,
  PALETTE_LIMITS,
  PALETTE_VARIABLES,
  THEME_VARIABLES,
  loadTheme,
  parseColor,
} from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { D332_INPUTS, VOCABULARY, everyTable } from './diagram-themes.ts';
import { hex } from './hex.ts';
import { sameAsV12, v12Palette, v13Value } from './neo-compare.ts';
import { v12Table, type V12Table } from './v12-calls.ts';

/**
 * v12 12.2.0's resolved theme variables (`getConfig().themeVariables`) that this spec reads, per
 * theme, each value with no override and the overrides that change it (D654’s form); printed once
 * from v12 (#1613, D863).
 */
const V12_VARS: V12Table = {
  overrides: [],
  themes: {
    neo: {
      fontFamily: 'arial, sans-serif',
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
      edgeLabelBackground: 'hsl(-120, 0%, 80%)',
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
      dropShadow: 'drop-shadow( 0px 1px 2px rgba(0, 0, 0, 0.25));',
      scaleLabelColor: '#333',
      actorBkg: '#ffffff',
      actorBorder: 'hsl(0, 0%, 70%)',
      useGradient: true,
      gradientStart: '#0042eb',
      gradientStop: '#eb0042',
      classText: '#333',
      sectionBkgColor: 'hsl(60, 90%, 100%)',
      altSectionBkgColor: 'white',
      sectionBkgColor2: '#ECECFE',
      excludeBkgColor: '#eeeeee',
      gridColor: 'lightgrey',
      todayLineColor: 'red',
      vertLineColor: 'hsl(0, 0%, 70%)',
      taskBkgColor: '#ECECFE',
      taskBorderColor: 'hsl(0, 0%, 70%)',
      activeTaskBkgColor: 'hsl(240, 90%, 100%)',
      activeTaskBorderColor: '#ECECFE',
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
      quadrantPointFill: 'hsl(240, 90%, NaN%)',
      quadrantPointTextFill: '#333',
      quadrantXAxisTextFill: '#333',
      quadrantYAxisTextFill: '#333',
      quadrantInternalBorderStrokeFill: 'hsl(0, 0%, 70%)',
      quadrantExternalBorderStrokeFill: 'hsl(0, 0%, 70%)',
      quadrantTitleFill: '#333',
      requirementBackground: '#ECECFE',
      requirementBorderColor: 'hsl(0, 0%, 70%)',
      requirementBorderSize: '1',
      requirementTextColor: '#333',
      relationLabelBackground: 'hsl(-120, 0%, 80%)',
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
        dataLabelColor: undefined,
        dataLabelOutsideColor: undefined,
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
      border1: undefined,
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

const LOOK_GEOMETRY = Object.entries(VOCABULARY)
  .filter(([name, d]) => (d.kind === 'length' || d.kind === 'padding') && !(name in OLD))
  .filter(([name]) => !TIMELINE.includes(name) && !GITGRAPH.includes(name))
  .map(([name]) => name);

const LOOK_GEOMETRY_WHY =
  'D181, D152: v12 neo geometry comes from `look: neo`; v13 carries the redux family values';

/** Each difference from v12 neo, with the decision that makes it. */
const DIFFERENCES: Readonly<Record<string, string>> = {
  // D909: variables only the default theme's family (`indigo`) sets; neo draws as before.
  ...Object.fromEntries(
    Array.from({ length: 12 }, (_, i) => [
      `pieStroke${i + 1}`,
      'D909: v12 has no variable; unset here, so each slice keeps pieStrokeColor',
    ])
  ),
  flowchartEmbedFrameBkg:
    'D909: v12 has no variable; unset here, so an embedded diagram’s frame keeps the node fill',
  flowchartSymbolColor:
    'D909: v12 has no variable; unset here, so the solid symbols keep the node border',
  stateEmbedFrameBkg:
    'D909: v12 has no variable; unset here, so an embedded diagram’s frame keeps the state fill',
  pieEmptyStrokeColor:
    'D909: v12 has no variable; unset here, so an empty pie keeps its outer circle’s colour',
  stateCompositePalette:
    'D909: v12 has no variable; on here, as v12 takes each composite’s colour from the palette',
  xyChartBarStrokeColor:
    'D909: v12 has no variable; read only at a bar stroke width above 0, which is 0 here',
  xyChartDataLabelColor:
    'D333(b): v12 neo sets no xyChart.dataLabelColor (its DB drew theme-default’s); v13 takes primaryTextColor',
  xyChartDataLabelOutsideColor:
    'D749: v12 has no variable; it drew labels outside the bars in dataLabelColor; v13 takes primaryTextColor',
  dropShadow: 'D181: the same blurred shadow, written in the syntax `checkFilter` accepts',
  embedBkg:
    'D903: v13 embedded-diagram panel fill, defaulting to background (v12 has no embedded diagrams)',
  // Journey (#327): v12 sets neither; `.face` falls back to #FFF8DC and dots to actorColours.
  faceColor: 'D245: v12 sets no faceColor; v13 gives its `.face` fallback #FFF8DC as the value',
  ...Object.fromEntries(
    [0, 1, 2, 3, 4, 5].map((i) => [`actor${i}`, 'D249: author-only; no theme sets actor<n>'])
  ),
  tagBorder: "D267: author-only, v12's other name for tagLabelBorder; no theme sets it",
  // Requirement (#574): v12 declared these but drew mainBkg, nodeBorder and strokeWidth.
  requirementBackground: 'D435, D541: v12 resolved primaryColor; it drew the box in mainBkg',
  requirementBorderColor:
    'D435, D541: v12 resolved primaryBorderColor; it stroked the box with nodeBorder (the gradient)',
  requirementBorderSize: "D435, D541: v12 resolved '1'; v12 neo drew the box at strokeWidth",
  // v13 variables for what v12 decides by look or by theme name.
  rowOdd: 'D152: v12 neo-look ER rows show the entity fill (mainBkg)',
  rowEven: 'D152: v12 neo-look ER rows show the entity fill (mainBkg)',
  erMarkerFill: 'D152: v12 `zero_or_one_neo` fills the zero circle with the node fill',
  ...Object.fromEntries(
    ['erRowOddTextColor', 'erRowEvenTextColor'].map((n) => [
      n,
      '#799 (spec #795): v13 ink for ER attribute text on its own row; neo rows show the entity fill, so the renderer keeps nodeTextColor',
    ])
  ),
  critTextColor:
    'D574: v13 ink for text on a critical gantt bar (v12 `.critText0` took taskTextColor); taskTextColor here',
  compositeTitleColor:
    'D638: v12 has no variable; it drew composite titles in stateLabelColor; v13 neo takes titleColor',
  edgeLabelBackground: 'D628: every edge label is filled with the theme background',
  erEdgeLabelBackground: 'D628: every edge label is filled with the theme background',
  relationLabelBackground: 'D628: every edge label is filled with the theme background',
  classEdgeLabelBackground: 'D628, D715: v13 class tag fill; edgeLabelBackground here',
  classEdgeLabelColor: 'D713: v13 ink for the class tag; textColor here, where it reads',
  flowchartEdgeLabelBackground: 'D715: v12 has no variable; the tag fill, D628',
  flowchartEdgeLabelColor: 'D715: v12 has no variable; the tag ink, D713',
  fontFamily:
    'D895: one default font stack for every theme, Arimo first; v12 neo drew arial, sans-serif',
  stateEdgeLabelBackground: 'D715: v12 has no variable; the tag fill, D628',
  stateEdgeLabelColor: 'D715: v12 has no variable; the tag ink, D713',
  erEdgeLabelColor: 'D715: v12 has no variable; the tag ink, D713',
  requirementEdgeLabelBackground: 'D715: v12 has no variable; the tag fill, D628',
  requirementEdgeLabelColor: 'D715: v12 has no variable; the tag ink, D713',
  border1: 'D152: v12 neo leaves it unset; no ported diagram reads it (usedBy is empty)',
  quadrantPointFill:
    'D231: v12 resolved it to hsl(…, NaN%); v13 defaults to textColor, as v12 points showed',
  // Gantt (#385): v12 theme-neo took these from its own #ECECFE, which no shared variable holds;
  // they derive from primaryColor (GAPS #385, "For the maintainer").
  ...Object.fromEntries(
    ['taskBkgColor', 'activeTaskBorderColor'].map((n) => [
      n,
      'D331: no theme spec names a gantt variable; derived from primaryColor',
    ])
  ),
  // Gantt's tinted bands: v12's first band was white on the white page (mermaid-js/mermaid-v13#1664).
  sectionBkgColor:
    'D889: lightenHsl(cScale0, 5%), a band that shows; v12 drew tertiaryColor, white',
  sectionBkgColor2: 'D889, D730: repeats sectionBkgColor; v12 drew its own #ECECFE',
  ...Object.fromEntries(LOOK_GEOMETRY.map((n) => [n, LOOK_GEOMETRY_WHY])),
  ...Object.fromEntries(
    TIMELINE.map((n) => [n, 'D227: v12 has no variable; theme neo drew classic timeline boxes'])
  ),
  ...Object.fromEntries(
    Object.keys(VOCABULARY)
      .filter((n) => n.startsWith('mindmap'))
      .map((n) => [n, 'D288, D152: v12 has no variable; it chose mindmap paint by look and theme'])
  ),
  ...Object.fromEntries(
    GITGRAPH.map((n) => [n, 'D266: v12 has no value; theme neo drew classic gitGraph geometry'])
  ),
};

describe('neo against v12 12.2.0 (#225, D151, D181)', () => {
  it('loads v12 neo', () => {
    expect(OLD.fontFamily).toBe('arial, sans-serif');
    expect(OLD.radius).toBe(3);
  });

  it('differs from v12 only where a decision says so', () => {
    const vocabulary = Object.keys(VOCABULARY).filter(
      (n) => !D332_INPUTS.includes(n) && !sameAsV12(OLD, neo, n)
    );
    const palettes = PALETTE_VARIABLES.filter((p) => !D332_INPUTS.includes(p)).filter(
      (p) => JSON.stringify(v12Palette(OLD, p).map(hex)) !== JSON.stringify(neo.palette(p).map(hex))
    );
    expect([...vocabulary, ...palettes].sort()).toEqual(Object.keys(DIFFERENCES).sort());
  });

  it('draws the same shadow as v12 (D181)', () => {
    const shadow = /^drop-shadow\(\s*(\S+)\s+(\S+)\s+(\S+)\s+(.+?)\);?$/;
    const [, ...a] = shadow.exec(String(OLD.dropShadow).trim()) ?? [];
    const [, ...b] = shadow.exec(neo.filter('dropShadow')) ?? [];
    expect(b.slice(0, 3).map((x) => Number.parseFloat(x))).toEqual(
      a.slice(0, 3).map((x) => Number.parseFloat(x))
    );
    expect(parseColor(b[3]!)).toEqual(parseColor(a[3]!));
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

  it('lists border1 only because nothing reads it', () => {
    expect(OLD.border1).toBeUndefined();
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
