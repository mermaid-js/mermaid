import type { DiagramThemeVarDef } from '@mermaid-js/core/theme';

/** `usedBy` of every row: the ZenUML diagram reads them all. */
const ZENUML: readonly string[] = ['zenuml'];

/**
 * ZenUML's own theme variables (D331): participant, lifeline, message, activation, fragment,
 * divider and starter colours, plus family geometry. `pnpm gen:theme` writes the runtime half
 * to `generated/variables.ts`.
 */
export const THEME_VARIABLES: Readonly<Record<string, DiagramThemeVarDef>> = {
  zenumlActorTextColor: { alias: 'zat', kind: 'color', usedBy: ZENUML },
  zenumlLifelineColor: { alias: 'zlc', kind: 'color', usedBy: ZENUML },
  zenumlMessageColor: { alias: 'zmc', kind: 'color', usedBy: ZENUML },
  zenumlMessageTextColor: { alias: 'zmt', kind: 'color', usedBy: ZENUML },
  zenumlActivationBkg: { alias: 'zab', kind: 'color', usedBy: ZENUML },
  zenumlActivationBorder: { alias: 'zar', kind: 'color', usedBy: ZENUML },
  zenumlFragmentBkg: { alias: 'zfb', kind: 'color', usedBy: ZENUML },
  zenumlFragmentBorder: { alias: 'zfr', kind: 'color', usedBy: ZENUML },
  zenumlFragmentTextColor: { alias: 'zft', kind: 'color', usedBy: ZENUML },
  zenumlDividerBkg: { alias: 'zdb', kind: 'color', usedBy: ZENUML },
  zenumlDividerBorder: { alias: 'zdr', kind: 'color', usedBy: ZENUML },
  zenumlStarterColor: { alias: 'zsc', kind: 'color', usedBy: ZENUML },
  // Geometry by theme family, read as numbers at render time.
  zenumlActorRadius: { alias: 'zrx', kind: 'length', usedBy: ZENUML },
  zenumlGlyphBand: { alias: 'zgb', kind: 'length', usedBy: ZENUML },
};

/** The inventory doc's note (`v13/docs/theme-variables.md`): what the rows below do not show. */
export const THEME_NOTE =
  'ZenUML participant boxes take the shared `actorBkg` and `actorBorder` with `zenumlActorTextColor` ink, `zenumlActorRadius` corner rounding and `zenumlGlyphBand` header band height (`0` in classic themes, `44` in redux and neo). Lifelines follow `zenumlLifelineColor`, messages and their labels follow `zenumlMessageColor` and `zenumlMessageTextColor`, activation bars use `zenumlActivationBkg`/`zenumlActivationBorder`, control-flow fragments use `zenumlFragmentBkg`/`zenumlFragmentBorder`/`zenumlFragmentTextColor`, section dividers use `zenumlDividerBkg`/`zenumlDividerBorder`, and the `@Starter` indicator uses `zenumlStarterColor`.';
