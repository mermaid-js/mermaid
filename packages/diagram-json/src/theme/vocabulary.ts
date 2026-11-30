import type { DiagramThemeVarDef } from '@mermaid-js/core/theme';

/** `usedBy` of every row: the JSON diagram reads them all. */
const JSON: readonly string[] = ['json'];

/**
 * The JSON diagram's theme variables (spec #1519, D795): every colour it draws that is not a
 * shared token. `jsonHeaderBkg<n>` and `jsonBorder<n>` have one row per depth slot
 * (`DEPTH_SLOTS` in `depth.ts`). The rules are on the table (`table.ts`). `pnpm gen:theme` writes
 * `generated/variables.ts` from them.
 */
export const THEME_VARIABLES: Readonly<Record<string, DiagramThemeVarDef>> = {
  jsonHeaderBkg0: { alias: 'jh0', kind: 'color', usedBy: JSON },
  jsonHeaderBkg1: { alias: 'jh1', kind: 'color', usedBy: JSON },
  jsonHeaderBkg2: { alias: 'jh2', kind: 'color', usedBy: JSON },
  jsonHeaderBkg3: { alias: 'jh3', kind: 'color', usedBy: JSON },
  jsonHeaderBkg4: { alias: 'jh4', kind: 'color', usedBy: JSON },
  jsonHeaderBkg5: { alias: 'jh5', kind: 'color', usedBy: JSON },
  jsonHeaderBkg6: { alias: 'jh6', kind: 'color', usedBy: JSON },
  jsonHeaderBkg7: { alias: 'jh7', kind: 'color', usedBy: JSON },
  jsonHeaderBkg8: { alias: 'jh8', kind: 'color', usedBy: JSON },
  jsonHeaderBkg9: { alias: 'jh9', kind: 'color', usedBy: JSON },
  jsonHeaderBkg10: { alias: 'jh10', kind: 'color', usedBy: JSON },
  jsonHeaderBkg11: { alias: 'jh11', kind: 'color', usedBy: JSON },
  jsonBorder0: { alias: 'jb0', kind: 'color', usedBy: JSON },
  jsonBorder1: { alias: 'jb1', kind: 'color', usedBy: JSON },
  jsonBorder2: { alias: 'jb2', kind: 'color', usedBy: JSON },
  jsonBorder3: { alias: 'jb3', kind: 'color', usedBy: JSON },
  jsonBorder4: { alias: 'jb4', kind: 'color', usedBy: JSON },
  jsonBorder5: { alias: 'jb5', kind: 'color', usedBy: JSON },
  jsonBorder6: { alias: 'jb6', kind: 'color', usedBy: JSON },
  jsonBorder7: { alias: 'jb7', kind: 'color', usedBy: JSON },
  jsonBorder8: { alias: 'jb8', kind: 'color', usedBy: JSON },
  jsonBorder9: { alias: 'jb9', kind: 'color', usedBy: JSON },
  jsonBorder10: { alias: 'jb10', kind: 'color', usedBy: JSON },
  jsonBorder11: { alias: 'jb11', kind: 'color', usedBy: JSON },
  jsonHeaderTextColor: { alias: 'jhc', kind: 'color', usedBy: JSON },
  jsonBoxBkg: { alias: 'jbb', kind: 'color', usedBy: JSON },
  jsonRowSeparator: { alias: 'jrs', kind: 'color', usedBy: JSON },
  jsonKeyColor: { alias: 'jkc', kind: 'color', usedBy: JSON },
  jsonStringColor: { alias: 'jsc', kind: 'color', usedBy: JSON },
  jsonNumberColor: { alias: 'jnc', kind: 'color', usedBy: JSON },
  jsonBooleanColor: { alias: 'jtc', kind: 'color', usedBy: JSON },
  jsonNullColor: { alias: 'jzc', kind: 'color', usedBy: JSON },
  jsonSummaryColor: { alias: 'jmc', kind: 'color', usedBy: JSON },
  jsonSwatchBorder: { alias: 'jsb', kind: 'color', usedBy: JSON },
  jsonEdgeColor: { alias: 'jec', kind: 'color', usedBy: JSON },
  jsonCollapsedColor: { alias: 'jcc', kind: 'color', usedBy: JSON },
};

/** The inventory doc's note (`v13/docs/theme-variables.md`): what the rows below do not show. */
export const THEME_NOTE =
  'A box’s header fill and border go by its depth (D795): `jsonHeaderBkg<n>` and `jsonBorder<n>` are slot `n` of `bkgColorArray` and `borderColorArray`, and a box deeper than the last slot starts again at the first. A theme with empty palettes draws every depth alike. A port dot is white, ringed in its box’s border colour. A folded row shows three dots in `jsonCollapsedColor` instead of its port.';
