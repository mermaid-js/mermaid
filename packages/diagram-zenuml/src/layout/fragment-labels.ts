import { resolveEmoji } from '../emoji.ts';
import type { ZenumlFragment } from '../model.ts';
import { measureText, type ZenumlFonts, type ZenumlLayoutContext } from './measure.ts';
import type { ZenumlMetrics } from './metrics.ts';
import type { FragmentLayout, FragmentSectionLayout, Rect } from './types.ts';

export function formatGuardLabel(
  kind: string,
  written: string | undefined,
  isFirst: boolean
): string | undefined {
  const label = written === undefined ? undefined : resolveEmoji(written);
  if (isFirst) return label ? `[${label}]` : undefined;
  if (label) return `[${kind} ${label}]`;
  return `[${kind}]`;
}

export function fragmentGuardText(
  stmt: ZenumlFragment
): Pick<FragmentLayout, 'guardCondition' | 'guardKeyword'> {
  const written = stmt.sections[0]?.label ?? stmt.label;
  if (!written) return {};
  const guardCondition = resolveEmoji(written);
  if (stmt.fragment === 'alt' || stmt.fragment === 'opt')
    return { guardCondition, guardKeyword: 'if' };
  if (stmt.fragment === 'loop')
    return { guardCondition, guardKeyword: stmt.sections[0]?.kind ?? 'loop' };
  return { guardCondition };
}

export function measureFragmentGuard(
  stmt: ZenumlFragment,
  fonts: ZenumlFonts,
  ctx: ZenumlLayoutContext,
  m: ZenumlMetrics
): {
  readonly guardLabel?: string;
  readonly guardBox?: ReturnType<typeof measureText>;
  readonly guardH: number;
} {
  const firstSection = stmt.sections[0];
  const guardLabel = formatGuardLabel(
    firstSection?.kind ?? stmt.fragment,
    firstSection?.label ?? stmt.label,
    true
  );
  if (!guardLabel) return { guardH: 0 };
  const guardBox = measureText(guardLabel, fonts.small, ctx, Infinity, undefined, false);
  const guardH = guardBox.height + (m.cells ? 1 : 6);
  return { guardLabel, guardBox, guardH };
}

export function positionFragmentSections(
  sections: readonly FragmentSectionLayout[],
  x1: number,
  m: ZenumlMetrics
): FragmentSectionLayout[] {
  return sections.map((s) =>
    s.labelBox
      ? {
          ...s,
          labelX: x1 + m.fragmentTabPadX + s.labelBox.width / 2,
          labelY: s.y + m.fragmentSectionHeaderH / 2,
        }
      : s
  );
}

export function buildFragmentGuardFields(
  guardLabel: string | undefined,
  guardBox: ReturnType<typeof measureText> | undefined,
  tabRect: Rect,
  topY: number,
  m: ZenumlMetrics
): Partial<FragmentLayout> {
  if (!guardLabel || !guardBox) return {};
  return {
    guardLabel,
    guardBox,
    guardX: tabRect.x + (m.cells ? tabRect.width + m.fragmentGuardGapX : 4) + guardBox.width / 2,
    guardY: m.cells
      ? topY + tabRect.height / 2
      : tabRect.y + tabRect.height + 19 - guardBox.baseline + guardBox.height / 2,
  };
}
