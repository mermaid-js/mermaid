import type { DiagramThemeTable } from '@mermaid-js/core/theme';
import { slotOutline, slotTint } from '@mermaid-js/shared/theme/tint';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';

/** The palette slots sections take (v12 `MAX_SECTIONS`: slot 0 is the root's). */
const SECTION_SLOTS = Array.from({ length: 11 }, (_, i) => i + 1);

/** A rule for each section slot's fill and for its outline. */
const perSlot = (
  fill: (k: number) => string,
  border: (k: number) => string
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    SECTION_SLOTS.flatMap((k) => [
      [`mindmapSectionFill${k}`, fill(k)],
      [`mindmapSectionBorder${k}`, border(k)],
    ])
  );

/** What an outlined node of section slot `k` takes in every family before D909: `cScale<k>`. */
const scale = (k: number): string => `cScale${k}`;

/**
 * D909 "tint and outline" for section slot `k`: the slot's pale fill and its outline. An
 * author's `cScale<k>`, which paints the node in the redux themes, still paints both.
 */
const TINTS = perSlot(
  (k) => `ifSet(cScale${k}, ${slotTint(k)})`,
  (k) => `ifSet(cScale${k}, ${slotOutline(k)})`
);

/** No tint, and a root labelled like any other node. */
const PLAIN = { mindmapTintedNodes: false, mindmapRootFontWeight: 400 };

/**
 * The mindmap's theme table (`DiagramPlugin.theme`, D331, spec #414 T1b): its paint flags by
 * family (D288, D909). Its root reads the shared `git` and `gitBranchLabel` palettes (slot 0) and
 * its levels `cScale`, `cScaleInv` and `cScaleLabel`, all core's.
 */
export const theme: DiagramThemeTable = {
  vars: THEME_VARIABLE_TABLE,
  rules: { light: perSlot(scale, scale) },
  families: {
    // v12 classic: plain nodes with four rounded corners and a rule, no outline, `cScale` edges.
    classic: {
      tokens: {
        mindmapRoundedNodes: false,
        mindmapOutlinedNodes: false,
        mindmapBorderEdges: false,
        ...PLAIN,
        // Read only with the tint: elsewhere the root's outline, if any, is `strokeWidth` wide.
        mindmapRootStrokeWidth: 1,
      },
    },
    // v12's redux themes (`mindmapDb.ts` and `styles.ts` for a redux theme name): plain
    // nodes rounded, v12 neo's outlined nodes, edges in `nodeBorder`.
    redux: {
      tokens: {
        mindmapRoundedNodes: true,
        mindmapOutlinedNodes: true,
        mindmapBorderEdges: true,
        ...PLAIN,
        mindmapRootStrokeWidth: 2,
      },
    },
    // D909: the redux shapes with section nodes as "tint and outline", text in `textColor`,
    // edges in `lineColor`, and the root a `mainBkg` disc with a 3 px `lineColor` ring and a
    // semibold label.
    indigo: {
      fallback: 'redux',
      tokens: { mindmapTintedNodes: true, mindmapRootStrokeWidth: 3, mindmapRootFontWeight: 600 },
      rules: TINTS,
    },
    // v12's neo theme (`look: neo`): outlined nodes, plain ones flat-bottomed, `cScale` edges;
    // the family's dark theme draws its edges in `nodeBorder`, as the redux themes do (v12
    // `styles.ts`).
    neo: {
      tokens: {
        mindmapRoundedNodes: false,
        mindmapOutlinedNodes: true,
        mindmapBorderEdges: false,
        ...PLAIN,
        mindmapRootStrokeWidth: 2,
      },
      dark: { tokens: { mindmapBorderEdges: true } },
    },
  },
};
