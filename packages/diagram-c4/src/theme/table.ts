import type { DiagramThemeTable } from '@mermaid-js/core/theme';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';

/**
 * c4-beta's element colours in light themes (spec #730 T2, D592): the prototype's literals, in
 * the order person, software system, container, component, infrastructure node, external. A kind's
 * `Color` is its text and its `Border` its outline (v12's #7868 named the first `...Bkg`). The
 * container, component and external `Color` are the prototype's hue darkened until the text reads
 * at 4.5:1 on the `base` theme's `#f4f4f4`, the least white of the light themes (`#438dd5`, `#85bbf0` and `#999999` read at 3.5, 2.0 and 2.9).
 */
const ELEMENT_LIGHT = {
  c4PersonColor: '#08427b',
  c4PersonBorder: '#073b6f',
  c4SoftwareSystemColor: '#1168bd',
  c4SoftwareSystemBorder: '#3c7fc0',
  c4ContainerColor: '#296eb8',
  c4ContainerBorder: '#3c7fc0',
  c4ComponentColor: '#216ec8',
  c4ComponentBorder: '#5591ce',
  c4InfrastructureNodeColor: '#6b6b6b',
  c4InfrastructureNodeBorder: '#5a5a5a',
  c4ExternalColor: '#6c6c6c',
  c4ExternalBorder: '#8a8a8a',
} as const;

/**
 * The same hues under the dark trait (D333(b)): the prototype's lightened values, raised until
 * a `Color` reads at 4.5:1 and a `Border` at 3:1 on the dark themes' `#333333` page (a person's
 * `#0b5cab` is 1.9:1 there), with the blue borders stepped apart from deep royal (`Person`) to
 * light sky (`Component`) so every element kind and legend swatch reads distinctly (#1545).
 */
const ELEMENT_DARK = {
  c4PersonColor: '#449ff4',
  c4PersonBorder: '#0a7fe5',
  c4SoftwareSystemColor: '#51a0ec',
  c4SoftwareSystemBorder: '#3d84c7',
  c4ContainerColor: '#60a0dc',
  c4ContainerBorder: '#62a3e0',
  c4ComponentColor: '#6eaeed',
  c4ComponentBorder: '#96c7f7',
  c4InfrastructureNodeColor: '#9e9e9e',
  c4InfrastructureNodeBorder: '#8d8d8d',
  c4ExternalColor: '#bfbfbf',
  c4ExternalBorder: '#b0b0b0',
} as const;

/**
 * Legacy C4's element colours (D909): v12's `c4` config defaults (`C4DiagramConfig`, which the
 * schema still documents; `conformance/src/c4-layout-literals.spec.ts` holds the two together),
 * as v12 wrote them, by group: a `_db` and a `_queue` kind share their group's pair. They are the
 * rule of every theme but the `indigo` family's, light and dark alike, as v12 drew them.
 */
const LEGACY_ELEMENTS = {
  c4PersonBgColor: '#08427B',
  c4PersonBorderColor: '#073B6F',
  c4ExternalPersonBgColor: '#686868',
  c4ExternalPersonBorderColor: '#8A8A8A',
  c4SystemBgColor: '#1168BD',
  c4SystemBorderColor: '#3C7FC0',
  c4ExternalSystemBgColor: '#999999',
  c4ExternalSystemBorderColor: '#8A8A8A',
  c4ContainerBgColor: '#438DD5',
  c4ContainerBorderColor: '#3C7FC0',
  c4ExternalContainerBgColor: '#B3B3B3',
  c4ExternalContainerBorderColor: '#A6A6A6',
  c4ComponentBgColor: '#85BBF0',
  c4ComponentBorderColor: '#78A8D8',
  c4ExternalComponentBgColor: '#CCCCCC',
  c4ExternalComponentBorderColor: '#BFBFBF',
  // v12's element text (`c4ShapeAdapter.ts`), on every fill.
  c4ElementTextColor: '#FFFFFF',
  c4ElementAltTextColor: '#FFFFFF',
} as const;

const OWN = ['Person', 'System', 'Container', 'Component'] as const;

/** One rule for the `part` (`BgColor`, `BorderColor`) of every own group, or of every external one. */
const forGroups = (external: boolean, part: string, rule: string): Record<string, string> =>
  Object.fromEntries(OWN.map((g) => [`c4${external ? 'External' : ''}${g}${part}`, rule]));

/**
 * How much of its border colour each group's fill takes (D909). v12 told the four groups apart
 * by four blues, the person the darkest and the component the lightest; here they are four
 * nuances of one fill, in the same order.
 */
const NUANCE = { Person: 24, System: 12, Container: 0, Component: -1 } as const;

/** The fill of every own group, or of every external one: `fill` with its nuance of `border`. */
const nuances = (external: boolean, fill: string, border: string): Record<string, string> =>
  Object.fromEntries(
    OWN.map((g) => {
      const part = NUANCE[g];
      // The lightest is half way to the page.
      const rule = part < 0 ? `mix(${fill}, background, 50%)` : `mix(${fill}, ${border}, ${part}%)`;
      return [`c4${external ? 'External' : ''}${g}BgColor`, part === 0 ? fill : rule];
    })
  );

/**
 * The `indigo` family's legacy C4 (D909): an own element is the theme's box (`mainBkg` inside
 * `nodeBorder`), an external one a neutral grey, each group in its nuance of that fill, and the
 * text the page's ink, with the page's `background` for a fill an author chose that the ink does
 * not read on. Boundaries are a muted ink.
 */
const INDIGO = {
  ...nuances(false, 'mainBkg', 'nodeBorder'),
  ...forGroups(false, 'BorderColor', 'nodeBorder'),
  ...nuances(true, '#f5f5f7', '#8b8d9c'),
  ...forGroups(true, 'BorderColor', '#8b8d9c'),
  c4ElementTextColor: 'textColor',
  c4ElementAltTextColor: 'background',
  c4BoundaryColor: '#5b5e78',
};

const INDIGO_DARK = {
  ...nuances(true, '#1d1e2b', '#7d7f92'),
  ...forGroups(true, 'BorderColor', '#7d7f92'),
  c4BoundaryColor: '#b9bbd0',
};

/**
 * C4's theme table (`DiagramPlugin.theme`, D331, D456; `v13/docs/agents/runs/414/CONTRACT.md`).
 * v12 C4 is "fixed style": its relations and boundaries are `#444444` literals
 * (`svgDraw.ts:30-31, 141-142, 167-205`), its title takes the page's `textColor` (the root
 * `fill` of v12's style sheet), and its element palette is config. The light rules are those
 * values for boundaries, so light themes draw what v12 drew; under a dark theme or `darkMode`
 * (the `dark` trait, never a theme name) boundaries take `nodeBorder`, which v12 left dark on
 * dark (D333(b)). Relations take the page's `textColor` in every theme (D714), and a relation
 * label's tag the edge-label variables (D713, D715). The title's `textColor` is already the
 * page's ink in both.
 * Every family but `indigo` takes the same rules: v12 C4 has no theme-name branch, gradient or
 * shadow (D227). The `c4<Kind>Color` and `c4<Kind>Border` rows are c4-beta's alone; legacy C4's
 * are `LEGACY_ELEMENTS`, under the config palette an author sets (D456, D909).
 */
export const theme: DiagramThemeTable = {
  vars: THEME_VARIABLE_TABLE,
  rules: {
    light: {
      c4RelationColor: 'textColor',
      c4BoundaryColor: '#444444',
      c4TitleColor: 'textColor',
      // A relation label's tag (#1351, D713, D714, D715): filled with the shared
      // edgeLabelBackground unless C4 sets its own, inked with textColor where it reads there,
      // else black or white.
      c4EdgeLabelBackground: 'edgeLabelBackground',
      c4EdgeLabelColor:
        'contrast(c4EdgeLabelBackground, textColor, contrast(c4EdgeLabelBackground, #000000, #ffffff))',
      ...ELEMENT_LIGHT,
      ...LEGACY_ELEMENTS,
    },
    dark: {
      c4BoundaryColor: 'nodeBorder',
      c4TitleColor: 'textColor',
      ...ELEMENT_DARK,
    },
  },
  families: {
    indigo: { rules: INDIGO, dark: { rules: INDIGO_DARK } },
  },
};
