import type { DiagramThemeVarDef } from '@mermaid-js/core/theme';

/** `usedBy` of every row: the JSON diagram reads them all. */
const JSON: readonly string[] = ['json'];

/**
 * The JSON diagram's theme variables (spec #1519, D795): every colour it draws that is not a
 * shared token. The rules are on the table (`table.ts`). `pnpm gen:theme` writes
 * `generated/variables.ts` from them.
 */
export const THEME_VARIABLES: Readonly<Record<string, DiagramThemeVarDef>> = {
  jsonHeaderBkg0: { alias: 'jh0', kind: 'color', usedBy: JSON },
  jsonBorder0: { alias: 'jb0', kind: 'color', usedBy: JSON },
  jsonBoxBkg: { alias: 'jbb', kind: 'color', usedBy: JSON },
  jsonRowSeparator: { alias: 'jrs', kind: 'color', usedBy: JSON },
  jsonKeyColor: { alias: 'jkc', kind: 'color', usedBy: JSON },
  jsonStringColor: { alias: 'jsc', kind: 'color', usedBy: JSON },
  jsonNumberColor: { alias: 'jnc', kind: 'color', usedBy: JSON },
  jsonBooleanColor: { alias: 'jtc', kind: 'color', usedBy: JSON },
  jsonNullColor: { alias: 'jzc', kind: 'color', usedBy: JSON },
  jsonSummaryColor: { alias: 'jmc', kind: 'color', usedBy: JSON },
};

/** The inventory doc's note (`v13/docs/theme-variables.md`): what the rows below do not show. */
export const THEME_NOTE =
  'A box’s header fill and border go by its depth (D795): `jsonHeaderBkg<n>` and `jsonBorder<n>` are slot `n` of `bkgColorArray` and `borderColorArray`. The root, depth 0, is the only box drawn so far.';
