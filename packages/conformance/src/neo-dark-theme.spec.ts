/**
 * #227: v13's `neo-dark` against v12 12.2.0's resolved `getThemeVariables()` for
 * `theme: 'neo-dark'` (D151: v12 is the oracle). Every variable in the v13 vocabulary and every
 * palette is compared; each one that differs is in `DIFFERENCES` with the decision that makes
 * it, and the list has to match the differences found exactly, so none is unlisted and none is
 * stale. D183 cleans neo-dark up: dark derivation, stroke width 2 and AA.
 */
import {
  DARK_RULES,
  NUMBERED_PALETTES,
  PALETTE_LIMITS,
  PALETTE_VARIABLES,
  contrastRatio,
  loadTheme,
  parseColor,
  type Rgba,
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
    'neo-dark': {
      fontFamily: 'arial, sans-serif',
      radius: 3,
      strokeWidth: 1,
      darkMode: undefined,
      primaryColor: '#1f2020',
      secondaryColor: 'hsl(180, 1.5873015873%, 28.3529411765%)',
      tertiaryColor: 'hsl(20, 1.5873015873%, 12.3529411765%)',
      background: '#333',
      primaryTextColor: '#e0dfdf',
      lineColor: '#cccccc',
      fontSize: '14px',
      primaryBorderColor: '#cccccc',
      secondaryBorderColor: 'hsl(180, 0%, 18.3529411765%)',
      tertiaryBorderColor: 'hsl(20, 0%, 2.3529411765%)',
      secondaryTextColor: 'rgb(183.8476190475, 181.5523809523, 181.5523809523)',
      tertiaryTextColor: 'rgb(222.9999999999, 223.6666666666, 223.9999999999)',
      textColor: '#ccc',
      mainBkg: '#2a2020',
      nodeBorder: '#ccc',
      nodeTextColor: '#e0dfdf',
      clusterBkg: 'hsl(20, 1.5873015873%, 12.3529411765%)',
      clusterBorder: 'hsl(20, 0%, 2.3529411765%)',
      titleColor: 'rgb(222.9999999999, 223.6666666666, 223.9999999999)',
      edgeLabelBackground: 'hsl(180, 1.5873015873%, 28.3529411765%)',
      arrowheadColor: '#cccccc',
      defaultLinkColor: '#cccccc',
      border1: '#ccc',
      border2: 'rgba(255, 255, 255, 0.25)',
      noteBkgColor: '#fff5ad',
      noteTextColor: '#333',
      noteBorderColor: 'hsl(52.6829268293, 60%, 73.9215686275%)',
      errorBkgColor: 'hsl(20, 1.5873015873%, 12.3529411765%)',
      errorTextColor: 'rgb(222.9999999999, 223.6666666666, 223.9999999999)',
      fontWeight: 'normal',
      dropShadow: 'drop-shadow( 1px 2px 2px rgba(185,185,185,0.2))',
      scaleLabelColor: '#e0dfdf',
      actorBkg: '#2a2020',
      actorBorder: '#cccccc',
      useGradient: true,
      gradientStart: '#0042eb',
      gradientStop: '#eb0042',
      classText: '#ccc',
      sectionBkgColor: 'hsl(20, 1.5873015873%, 12.3529411765%)',
      altSectionBkgColor: 'white',
      sectionBkgColor2: '#1f2020',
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
      pie5: 'hsl(180, 1.5873015873%, 18.3529411765%)',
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
      quadrantPointFill: 'hsl(180, 1.5873015873%, NaN%)',
      quadrantPointTextFill: '#e0dfdf',
      quadrantXAxisTextFill: '#e0dfdf',
      quadrantYAxisTextFill: '#e0dfdf',
      quadrantInternalBorderStrokeFill: '#cccccc',
      quadrantExternalBorderStrokeFill: '#cccccc',
      quadrantTitleFill: '#e0dfdf',
      requirementBackground: '#1f2020',
      requirementBorderColor: '#cccccc',
      requirementBorderSize: '1',
      requirementTextColor: '#e0dfdf',
      relationLabelBackground: 'hsl(180, 1.5873015873%, 28.3529411765%)',
      relationColor: '#cccccc',
      relationLabelColor: '#e0dfdf',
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
      altBackground: '#f0f0f0',
      stateLabelColor: '#e0dfdf',
      stateBkg: '#2a2020',
      transitionColor: '#cccccc',
      transitionLabelColor: '#ccc',
      xyChart: {
        backgroundColor: '#333',
        titleColor: '#e0dfdf',
        dataLabelColor: undefined,
        dataLabelOutsideColor: undefined,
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

const LOOK_GEOMETRY = Object.entries(VOCABULARY)
  .filter(([name, d]) => (d.kind === 'length' || d.kind === 'padding') && !(name in OLD))
  .filter(([name]) => !TIMELINE.includes(name) && !GITGRAPH.includes(name))
  .map(([name]) => name);

const LOOK_GEOMETRY_WHY =
  'D181, D152: v12 neo geometry comes from `look: neo`; v13 carries the redux family values';

/** v12 derived these with the light rules because it never set `darkMode` (D183). */
const DARK_DERIVED = [
  'secondaryBorderColor',
  'tertiaryBorderColor',
  'clusterBorder',
  'noteBorderColor',
] as const;

const DARK_WHY = 'D183: derived with the dark rules; v12 never set darkMode';

/** Each difference from v12 neo-dark, with the decision that makes it. */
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
    'D333(b), D749: v12 neo-dark sets no xyChart.dataLabelColor (its DB drew theme-default’s #131300); v13 sets #131300, unless primaryTextColor reads on the first bar colour',
  xyChartDataLabelOutsideColor:
    'D749: v12 has no variable; it drew labels outside the bars in dataLabelColor; v13 takes primaryTextColor',
  ...Object.fromEntries(DARK_DERIVED.map((n) => [n, DARK_WHY])),
  strokeWidth: 'D183: 2, as in neo; v12 neo-dark drew with 1',
  // Gantt's tinted bands: v12's were 1.06:1 from the page as drawn (mermaid-js/mermaid-v13#1664).
  sectionBkgColor: 'D889: cScale0, a band that shows; v12 drew tertiaryColor',
  sectionBkgColor2: 'D889, D730: repeats sectionBkgColor; v12 drew primaryColor',
  quadrantPointFill:
    'D231: v12 resolved it to hsl(…, NaN%); v13 defaults to textColor, as v12 points showed',
  secondaryTextColor: 'D183, R-THEME-9: v12 #b8b6b6 is 4.49:1 on secondaryColor; #b9b7b7 meets AA',
  altBackground: 'D189: #404040; v12 #f0f0f0 hid the #cccccc lines on a nested composite',
  pie5: "D333(a): darkenHsl(secondaryColor, 10%) of the hex colour; v12's #2e3030 is a rounding artefact",
  dropShadow: 'D181: the same blurred shadow, written in the syntax `checkFilter` accepts',
  embedBkg:
    'D903: v13 embedded-diagram panel fill, defaulting to background (v12 has no embedded diagrams)',
  // Journey (#327): v12 sets neither; `.face` falls back to #FFF8DC and dots to actorColours.
  faceColor: 'D245: v12 sets no faceColor; v13 gives its `.face` fallback #FFF8DC as the value',
  ...Object.fromEntries(
    [0, 1, 2, 3, 4, 5].map((i) => [`actor${i}`, 'D249: author-only; no theme sets actor<n>'])
  ),
  tagBorder: "D267: author-only, v12's other name for tagLabelBorder; no theme sets it",
  // Requirement (#574): v12 declared these but drew mainBkg, strokeWidth and edgeLabelBackground.
  requirementBackground: 'D435, D541: v12 resolved primaryColor; it drew the box in mainBkg',
  requirementBorderSize:
    "D435, D541, D183: v12 resolved '1' and drew strokeWidth (1 in v12 neo-dark); v13 strokeWidth is 2",
  relationLabelBackground: 'D628: every edge label is filled with the theme background',
  relationLabelColor:
    'D713: textColor (#cccccc) where it reads on the tag; v12 drew nodeTextColor (#e0dfdf)',
  requirementEdgeLabelBackground: 'D715: v12 has no variable; the tag fill, D628',
  requirementEdgeLabelColor: 'D715: v12 has no variable; the tag ink, D713',
  edgeLabelBackground: 'D628: every edge label is filled with the theme background',
  classEdgeLabelBackground: 'D628, D715: v13 class tag fill; edgeLabelBackground here',
  classEdgeLabelColor: 'D713: v13 ink for the class tag; textColor here, where it reads',
  flowchartEdgeLabelBackground: 'D715: v12 has no variable; the tag fill, D628',
  flowchartEdgeLabelColor: 'D715: v12 has no variable; the tag ink, D713',
  fontFamily:
    'D895: one default font stack for every theme, Arimo first; v12 neo-dark drew arial, sans-serif',
  stateEdgeLabelBackground: 'D715: v12 has no variable; the tag fill, D628',
  stateEdgeLabelColor: 'D715: v12 has no variable; the tag ink, D713',
  erEdgeLabelColor: 'D715: v12 has no variable; the tag ink, D713',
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
  erEdgeLabelBackground: 'D628: every edge label is filled with the theme background',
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

describe('neo-dark against v12 12.2.0 (#227, D151, D181, D183)', () => {
  it('loads v12 neo-dark, which never set darkMode', () => {
    expect(OLD.fontFamily).toBe('arial, sans-serif');
    expect(OLD.radius).toBe(3);
    expect(OLD.strokeWidth).toBe(1);
    expect(OLD.darkMode).toBeFalsy();
  });

  it('differs from v12 only where a decision says so', () => {
    const vocabulary = Object.keys(VOCABULARY).filter(
      (n) => !D332_INPUTS.includes(n) && !sameAsV12(OLD, neoDark, n)
    );
    const palettes = PALETTE_VARIABLES.filter((p) => !D332_INPUTS.includes(p)).filter(
      (p) =>
        JSON.stringify(v12Palette(OLD, p).map(hex)) !== JSON.stringify(neoDark.palette(p).map(hex))
    );
    expect([...vocabulary, ...palettes].sort()).toEqual(Object.keys(DIFFERENCES).sort());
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

  it('meets AA with the smallest change to v12 secondaryTextColor (D183, R-THEME-9)', () => {
    const on = neoDark.rgba('secondaryColor') as Rgba;
    expect(contrastRatio(parseColor(String(OLD.secondaryTextColor))!, on)).toBeLessThan(4.5);
    expect(contrastRatio(neoDark.rgba('secondaryTextColor') as Rgba, on)).toBeGreaterThanOrEqual(
      4.5
    );
  });

  it('keeps transitions visible on a nested composite body (D189)', () => {
    expect(hex(OLD.altBackground)).toBe('#f0f0f0');
    expect(hex(neoDark.value('altBackground'))).toBe('#404040');
    const lines = neoDark.rgba('lineColor') as Rgba;
    expect(contrastRatio(lines, parseColor(String(OLD.altBackground))!)).toBeLessThan(3);
    expect(contrastRatio(lines, neoDark.rgba('altBackground') as Rgba)).toBeGreaterThanOrEqual(3);
  });

  it('takes the neo tokens: stroke width 2, radius 3 (D181, D183)', () => {
    expect(neoDark.number('strokeWidth')).toBe(2);
    expect(neoDark.number('radius')).toBe(3);
    for (const name of LOOK_GEOMETRY)
      expect(v13Value(neoDark, name), name).toEqual(v13Value(neo, name));
  });

  it('draws the same shadow as v12 (D181)', () => {
    const shadow = /^drop-shadow\(\s*(\S+)\s+(\S+)\s+(\S+)\s+(.+?)\);?$/;
    const [, ...a] = shadow.exec(String(OLD.dropShadow).trim()) ?? [];
    const [, ...b] = shadow.exec(neoDark.filter('dropShadow')) ?? [];
    expect(b.slice(0, 3).map((x) => Number.parseFloat(x))).toEqual(
      a.slice(0, 3).map((x) => Number.parseFloat(x))
    );
    expect(parseColor(b[3]!)).toEqual(parseColor(a[3]!.replace(/\s+/g, '')));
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
