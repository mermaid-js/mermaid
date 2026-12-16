import type { DiagramThemeVarDef } from '@mermaid-js/core/theme';

/** `usedBy` of every row: event modeling reads them all. */
const EM: readonly string[] = ['eventmodeling'];

const color = (alias: string): DiagramThemeVarDef => ({ alias, kind: 'color', usedBy: EM });
const length = (alias: string): DiagramThemeVarDef => ({ alias, kind: 'length', usedBy: EM });
const weight = (alias: string): DiagramThemeVarDef => ({ alias, kind: 'weight', usedBy: EM });

/**
 * Event modeling's theme variables (spec #527 Q7, D527; spec #414 T0b, D331): v12's 14 flat
 * `em*` names, which only the classic themes set (`theme-*.js`), and `emTextColor`, new in v13,
 * for the box and lane text v12 left uncoloured. Flat only: v12 read no nested section.
 * `emSwimlaneBackgroundOdd` keeps its name, since authors set it.
 *
 * New in v13 (D909), each v12's literal in every family but indigo:
 *
 * - `emBoxRadius`, `emSwimlaneRadius`: the corner radius of a box and of a lane (v12 `rx 3`).
 * - `emBoxStrokeWidth`, `emRelationStrokeWidth`: the width of a box's outline and of a relation
 *   line (v12 1).
 * - `emNameFontWeight`: a box name's weight (v12 bold), which the layout measures in.
 * - `emSwimlaneLabelColor`, `emSwimlaneLabelFontSize`, `emSwimlaneLabelFontWeight`,
 *   `emSwimlaneLabelLetterSpacing`: a lane label's ink (v12 the text's), size (v12 the font
 *   size), weight (v12 bold) and letter spacing (v12 none); the layout measures in the last three.
 *
 * `pnpm gen:theme` writes `generated/variables.ts` from them.
 */
export const THEME_VARIABLES: Readonly<Record<string, DiagramThemeVarDef>> = {
  emUiFill: color('euf'),
  emUiStroke: color('eus'),
  emProcessorFill: color('epf'),
  emProcessorStroke: color('eps'),
  emReadModelFill: color('erf'),
  emReadModelStroke: color('ers'),
  emCommandFill: color('ecf'),
  emCommandStroke: color('ecs'),
  emEventFill: color('eef'),
  emEventStroke: color('ees'),
  emSwimlaneBackgroundOdd: color('elb'),
  emSwimlaneBackgroundStroke: color('els'),
  emRelationStroke: color('erl'),
  emArrowhead: color('eah'),
  emTextColor: color('etx'),
  emBoxRadius: length('ebr'),
  emBoxStrokeWidth: length('ebw'),
  emNameFontWeight: weight('enw'),
  emRelationStrokeWidth: length('erw'),
  emSwimlaneRadius: length('elr'),
  emSwimlaneLabelColor: color('elc'),
  emSwimlaneLabelFontSize: length('elz'),
  emSwimlaneLabelFontWeight: weight('elw'),
  emSwimlaneLabelLetterSpacing: length('elp'),
};
