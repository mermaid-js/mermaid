import type { DiagramThemeVarDef } from '@mermaid-js/core/theme';

/** `usedBy` of every row: c4 reads them all (c4-beta is the same package). */
const C4: readonly string[] = ['c4'];

/**
 * C4's theme variables (D331, D456): the colours v12 C4 drew as literals or took from the page,
 * so that dark themes can recolour them. Legacy C4's element palette is the sixteen
 * `c4<Group>BgColor` and `c4<Group>BorderColor` rows (D909), under the config's `<type>_bg_color`
 * and `<type>_border_color` when an author sets them; c4-beta's is the twelve `c4<Kind>Color` and
 * `c4<Kind>Border` rows (spec #730 T2). The rules are on the table (`table.ts`). `pnpm gen:theme`
 * writes `generated/variables.ts` from them.
 *
 * - `c4RelationColor`: relation lines (v12 `#444444`; the page's `textColor` since D714);
 * - `c4EdgeLabelBackground` and `c4EdgeLabelColor`: the fill and ink of a relation label's tag
 *   (D713, D715);
 * - `c4BoundaryColor`: boundary frames and their header text (v12 `#444444`);
 * - `c4TitleColor`: the diagram's title (v12: the page's `textColor`, which its `<text>` took);
 * - `c4<Kind>Color` and `c4<Kind>Border`, for a c4-beta person, softwareSystem, container,
 *   component, infrastructureNode and external element: its text, and its outline;
 * - `c4<Group>BgColor` and `c4<Group>BorderColor`, for a legacy C4 person, system, container and
 *   component and the external of each (`ExternalPerson`, ...): the fill and the outline of an
 *   element whose config key (`person_bg_color`, ...) no author set. A `_db` and a `_queue` kind
 *   take their group's rows (D909);
 * - `c4ElementTextColor`: a legacy C4 element's text (v12 `#FFFFFF`), and
 *   `c4ElementAltTextColor`: its text on a fill an author chose, where that reads better (D909).
 */
export const THEME_VARIABLES: Readonly<Record<string, DiagramThemeVarDef>> = {
  c4RelationColor: { alias: 'c4r', kind: 'color', usedBy: C4 },
  c4BoundaryColor: { alias: 'c4b', kind: 'color', usedBy: C4 },
  c4TitleColor: { alias: 'c4t', kind: 'color', usedBy: C4 },
  c4EdgeLabelBackground: { alias: 'c4elb', kind: 'color', usedBy: C4 },
  c4EdgeLabelColor: { alias: 'c4elc', kind: 'color', usedBy: C4 },
  c4PersonColor: { alias: 'c4pec', kind: 'color', usedBy: C4 },
  c4PersonBorder: { alias: 'c4peb', kind: 'color', usedBy: C4 },
  c4SoftwareSystemColor: { alias: 'c4ssc', kind: 'color', usedBy: C4 },
  c4SoftwareSystemBorder: { alias: 'c4ssb', kind: 'color', usedBy: C4 },
  c4ContainerColor: { alias: 'c4coc', kind: 'color', usedBy: C4 },
  c4ContainerBorder: { alias: 'c4cob', kind: 'color', usedBy: C4 },
  c4ComponentColor: { alias: 'c4cmc', kind: 'color', usedBy: C4 },
  c4ComponentBorder: { alias: 'c4cmb', kind: 'color', usedBy: C4 },
  c4InfrastructureNodeColor: { alias: 'c4inc', kind: 'color', usedBy: C4 },
  c4InfrastructureNodeBorder: { alias: 'c4inb', kind: 'color', usedBy: C4 },
  c4ExternalColor: { alias: 'c4exc', kind: 'color', usedBy: C4 },
  c4ExternalBorder: { alias: 'c4exb', kind: 'color', usedBy: C4 },
  c4PersonBgColor: { alias: 'c4pbg', kind: 'color', usedBy: C4 },
  c4PersonBorderColor: { alias: 'c4pbd', kind: 'color', usedBy: C4 },
  c4ExternalPersonBgColor: { alias: 'c4xpbg', kind: 'color', usedBy: C4 },
  c4ExternalPersonBorderColor: { alias: 'c4xpbd', kind: 'color', usedBy: C4 },
  c4SystemBgColor: { alias: 'c4sbg', kind: 'color', usedBy: C4 },
  c4SystemBorderColor: { alias: 'c4sbd', kind: 'color', usedBy: C4 },
  c4ExternalSystemBgColor: { alias: 'c4xsbg', kind: 'color', usedBy: C4 },
  c4ExternalSystemBorderColor: { alias: 'c4xsbd', kind: 'color', usedBy: C4 },
  c4ContainerBgColor: { alias: 'c4cbg', kind: 'color', usedBy: C4 },
  c4ContainerBorderColor: { alias: 'c4cbd', kind: 'color', usedBy: C4 },
  c4ExternalContainerBgColor: { alias: 'c4xcbg', kind: 'color', usedBy: C4 },
  c4ExternalContainerBorderColor: { alias: 'c4xcbd', kind: 'color', usedBy: C4 },
  c4ComponentBgColor: { alias: 'c4mbg', kind: 'color', usedBy: C4 },
  c4ComponentBorderColor: { alias: 'c4mbd', kind: 'color', usedBy: C4 },
  c4ExternalComponentBgColor: { alias: 'c4xmbg', kind: 'color', usedBy: C4 },
  c4ExternalComponentBorderColor: { alias: 'c4xmbd', kind: 'color', usedBy: C4 },
  c4ElementTextColor: { alias: 'c4etx', kind: 'color', usedBy: C4 },
  c4ElementAltTextColor: { alias: 'c4eta', kind: 'color', usedBy: C4 },
};
