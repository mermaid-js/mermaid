import type { DiagramThemeTable } from '@mermaid-js/core/theme';
import { slotOutline, slotTint } from '@mermaid-js/shared/theme/tint';
import { columnLabelVar, columnStrokeVar, columnVar, perSlot } from './columns.ts';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';

/**
 * A column title's ink (D893): `textColor` where it reaches AA on the
 * column's fill, else black or white, whichever reads better there. The same in every theme.
 */
const labels = perSlot(
  (n) => `contrast(kanbanColumn${n}, textColor, contrast(kanbanColumn${n}, #000000, #ffffff))`,
  columnLabelVar
);

/** A column's stroke is its fill (v12), but where a family outlines its columns (D909). */
const strokes = perSlot(columnVar, columnStrokeVar);
const lighter = { ...perSlot((n) => `lightenHsl(cScale${n}, 10%)`), ...labels, ...strokes };

// Darkening the redux and neo defaults can clip a slot to black (#9441).
// Only replace that result, keeping dark hues and author overrides intact.
const darkColumns = perSlot((n) => `replaceDefault(darkenHsl(cScale${n}, 10%), #000000, #1a1a1a)`);

/**
 * What every family before D909 draws: a column stroked in its own fill, 1 px wide (v12's CSS
 * default, `KANBAN_METRICS.stroke`).
 */
const PLAIN = { tokens: { kanbanColumnOutlined: false, kanbanColumnStrokeWidth: 1 } };

/**
 * D909 "tint and outline": slot `n`'s pale fill behind its outline. An author's `cScale<n>`,
 * which recolours the column elsewhere, still paints it, and an author's `kanbanColumn<n>` its
 * stroke too, as where the stroke is the fill.
 */
const TINTS = {
  ...perSlot((n) => `ifSet(cScale${n}, ${slotTint(n)})`),
  ...perSlot(
    (n) => `ifSet(${columnVar(n)}, ifSet(cScale${n}, ${slotOutline(n)}))`,
    columnStrokeVar
  ),
};

/**
 * Kanban's theme table (`DiagramPlugin.theme`, D331, D374, D741;
 * `v13/docs/agents/runs/414/CONTRACT.md`): `kanbanColumn<n>` is v12's `adjuster(cScale<n>, 10)`
 * (`styles.ts`): khroma's `lighten` by 10, or its `darken` under the `dark` trait (a dark theme or
 * `themeVariables.darkMode`, never a theme name). The classic family's dark theme (`dark`)
 * lightens, as v12 did, where v12 never set `darkMode` (D741): its family entry applies over the
 * table's dark rules, even with an author's `darkMode`. `neo-dark`, `redux-dark` and
 * `redux-dark-color` darken (D374). An author's `cScale<n>` recolours its columns.
 *
 * D909: the `indigo` family draws a column as "tint and outline": `kanbanColumn<n>` is the
 * slot's tint, its stroke `kanbanColumnStroke<n>` at 1.5 px (`kanbanColumnOutlined`). The title
 * ink is still picked against the fill. Every other family strokes a column in its fill.
 */
export const theme: DiagramThemeTable = {
  vars: THEME_VARIABLE_TABLE,
  rules: {
    light: lighter,
    dark: { ...perSlot((n) => `darkenHsl(cScale${n}, 10%)`), ...labels },
  },
  families: {
    classic: { ...PLAIN, dark: { rules: lighter } },
    redux: { ...PLAIN, dark: { rules: darkColumns } },
    neo: { fallback: 'redux' },
    indigo: {
      fallback: 'redux',
      tokens: { kanbanColumnOutlined: true, kanbanColumnStrokeWidth: 1.5 },
      // A softer blue than v12's for the `Low` priority bar: it reads on the dark page too.
      rules: { ...TINTS, kanbanLowPriorityColor: '#60a5fa' },
    },
  },
};
