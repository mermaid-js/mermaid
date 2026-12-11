// Group title placement (`LayoutGroup.titlePosition`) for the grid engine.
import type { LayoutGroup, Point } from '@mermaid-js/core/layout';

/** Whether the group's title sits in its bottom padding. */
export const isBottomTitle = (group: LayoutGroup): boolean =>
  group.titlePosition?.startsWith('bottom') === true;

/** Centre of a group's title within `[0, 0, width, height]`, `drop` from its band edge and `inset` from a side. */
export function groupTitleCentre(
  group: LayoutGroup,
  width: number,
  height: number,
  drop: number,
  inset: number
): Point {
  const pos = group.titlePosition;
  let side = 0;
  if (pos?.endsWith('left')) side = -1;
  else if (pos?.endsWith('right')) side = 1;
  const reach = width / 2 - inset - (group.title?.width ?? 0) / 2;
  return { x: width / 2 + side * reach, y: isBottomTitle(group) ? height - drop : drop };
}
