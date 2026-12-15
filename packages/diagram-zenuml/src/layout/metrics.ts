/**
 * ZenUML layout metrics table for both `px` (SVG) and `cell` (ASCII) unit profiles.
 * Reads `zenumlActorRadius` and `zenumlGlyphBand` from the active theme (D152) and
 * `actorMargin`, `mirrorActors`, `showSequenceNumbers` from `config.zenuml`.
 */
import type { ZenUMLDiagramConfig } from '@mermaid-js/core/config';
import { fromPx, type UnitProfile } from '@mermaid-js/core/layout/runtime';
import type { Theme } from '@mermaid-js/core/theme';
import { configNumber } from '@mermaid-js/shared/config/readers';

const MAX_CONFIG = 1e4;

/** Unit-profile lengths used by the ZenUML layout and renderer. */
export interface ZenumlMetrics {
  readonly cells: boolean;
  readonly actorMargin: number;
  readonly mirrorActors: boolean;
  readonly showSequenceNumbers: boolean;
  /** Corner radius from `zenumlActorRadius` (0 in cell mode). */
  readonly actorRadius: number;
  /** Icon glyph band height from `zenumlGlyphBand` (0 in classic / cell mode). */
  readonly glyphBand: number;
  readonly participantMinWidth: number;
  readonly participantMinHeight: number;
  readonly participantPadX: number;
  readonly participantPadY: number;
  readonly participantLineGap: number;
  readonly starterWidth: number;
  readonly starterRadius: number;
  readonly glyphClassicHeight: number;
  readonly glyphLabelGap: number;
  readonly groupPadX: number;
  readonly groupPadTop: number;
  readonly groupPadBottom: number;
  readonly groupLabelGap: number;
  readonly firstRowGap: number;
  readonly messageRowGap: number;
  readonly messageLabelGap: number;
  readonly messageLabelPadX: number;
  readonly selfLoopReach: number;
  readonly selfLoopDrop: number;
  readonly selfLoopAfterGap: number;
  readonly activationWidth: number;
  readonly activationStepX: number;
  readonly activationMinHeight: number;
  readonly activationPadBottom: number;
  readonly commentPadX: number;
  readonly commentPadY: number;
  readonly commentGapY: number;
  readonly commentMaxWidth: number;
  readonly fragmentPadX: number;
  readonly fragmentPadTop: number;
  readonly fragmentPadBottom: number;
  readonly fragmentNestStepX: number;
  readonly fragmentTabPadX: number;
  readonly fragmentTabHeight: number;
  readonly fragmentGuardGapX: number;
  readonly fragmentSectionGapY: number;
  readonly fragmentSectionHeaderH: number;
  readonly fragmentAfterGap: number;
  readonly refHeight: number;
  readonly refPadX: number;
  readonly refGapY: number;
  readonly dividerPadX: number;
  readonly dividerPadY: number;
  readonly dividerGapY: number;
  readonly titleGapY: number;
  readonly diagramMarginX: number;
  readonly diagramMarginY: number;
  readonly footerGapY: number;
  readonly numberRadius: number;
  readonly numberOffsetX: number;
  readonly arrowGap: number;
  readonly emptyWidth: number;
  readonly emptyHeight: number;
}

type BaseMetrics = Omit<
  ZenumlMetrics,
  'cells' | 'actorMargin' | 'mirrorActors' | 'showSequenceNumbers' | 'actorRadius' | 'glyphBand'
> & {
  readonly defaultActorMargin: number;
  readonly minActorMargin: number;
};

const PX: BaseMetrics = {
  defaultActorMargin: 50,
  minActorMargin: 16,
  participantMinWidth: 110,
  participantMinHeight: 44,
  participantPadX: 18,
  participantPadY: 10,
  participantLineGap: 4,
  starterWidth: 40,
  starterRadius: 10,
  glyphClassicHeight: 42,
  glyphLabelGap: 6,
  groupPadX: 16,
  groupPadTop: 12,
  groupPadBottom: 16,
  groupLabelGap: 8,
  firstRowGap: 30,
  messageRowGap: 26,
  messageLabelGap: 8,
  messageLabelPadX: 20,
  selfLoopReach: 44,
  selfLoopDrop: 24,
  selfLoopAfterGap: 14,
  activationWidth: 12,
  activationStepX: 5,
  activationMinHeight: 24,
  activationPadBottom: 12,
  commentPadX: 12,
  commentPadY: 8,
  commentGapY: 14,
  commentMaxWidth: 260,
  fragmentPadX: 18,
  fragmentPadTop: 10,
  fragmentPadBottom: 14,
  fragmentNestStepX: 12,
  fragmentTabPadX: 10,
  fragmentTabHeight: 22,
  fragmentGuardGapX: 10,
  fragmentSectionGapY: 12,
  fragmentSectionHeaderH: 22,
  fragmentAfterGap: 14,
  refHeight: 54,
  refPadX: 16,
  refGapY: 16,
  dividerPadX: 14,
  dividerPadY: 6,
  dividerGapY: 18,
  titleGapY: 18,
  diagramMarginX: 36,
  diagramMarginY: 24,
  footerGapY: 28,
  numberRadius: 9,
  numberOffsetX: 14,
  arrowGap: 2,
  emptyWidth: 200,
  emptyHeight: 80,
};

const CELL: BaseMetrics = {
  defaultActorMargin: 6,
  minActorMargin: 4,
  participantMinWidth: 5,
  participantMinHeight: 3,
  participantPadX: 2,
  participantPadY: 1,
  participantLineGap: 0,
  starterWidth: 5,
  starterRadius: 1,
  glyphClassicHeight: 0,
  glyphLabelGap: 0,
  groupPadX: 2,
  groupPadTop: 2,
  groupPadBottom: 1,
  groupLabelGap: 1,
  firstRowGap: 2,
  messageRowGap: 2,
  messageLabelGap: 1,
  messageLabelPadX: 4,
  selfLoopReach: 4,
  selfLoopDrop: 2,
  selfLoopAfterGap: 1,
  activationWidth: 2,
  activationStepX: 1,
  activationMinHeight: 2,
  activationPadBottom: 1,
  commentPadX: 2,
  commentPadY: 1,
  commentGapY: 1,
  commentMaxWidth: 40,
  fragmentPadX: 2,
  fragmentPadTop: 1,
  fragmentPadBottom: 1,
  fragmentNestStepX: 2,
  fragmentTabPadX: 1,
  fragmentTabHeight: 1,
  fragmentGuardGapX: 2,
  fragmentSectionGapY: 1,
  fragmentSectionHeaderH: 2,
  fragmentAfterGap: 1,
  refHeight: 3,
  refPadX: 2,
  refGapY: 1,
  dividerPadX: 2,
  dividerPadY: 0,
  dividerGapY: 2,
  titleGapY: 1,
  diagramMarginX: 1,
  diagramMarginY: 1,
  footerGapY: 2,
  numberRadius: 0,
  numberOffsetX: 0,
  arrowGap: 0,
  emptyWidth: 12,
  emptyHeight: 4,
};

function readThemeLength(theme: Pick<Theme, 'number'> | undefined, name: string): number {
  if (!theme) return 0;
  const v = theme.number(name);
  return Number.isFinite(v) && v > 0 ? Math.min(v, MAX_CONFIG) : 0;
}

/** Resolves ZenUML layout metrics for the active unit profile, config, and theme. */
export function zenumlMetrics(
  units: UnitProfile,
  config: Readonly<ZenUMLDiagramConfig> | undefined,
  theme?: Pick<Theme, 'number'>
): ZenumlMetrics {
  const cells = units.id === 'cell';
  const base = cells ? CELL : PX;
  const cfg = config as Readonly<Record<string, unknown>> | undefined;
  const marginPx = configNumber(cfg?.actorMargin, 0, MAX_CONFIG, true);
  const actorMargin =
    marginPx === undefined
      ? base.defaultActorMargin
      : fromPx(units, marginPx, 'x', base.minActorMargin);
  const actorRadius = cells ? 0 : readThemeLength(theme, 'zenumlActorRadius');
  const glyphBand = cells ? 0 : readThemeLength(theme, 'zenumlGlyphBand');
  const { defaultActorMargin: _d, minActorMargin: _m, ...rest } = base;
  return {
    ...rest,
    cells,
    actorMargin,
    mirrorActors: config?.mirrorActors === true,
    showSequenceNumbers: config?.showSequenceNumbers === true,
    actorRadius,
    glyphBand,
  };
}
