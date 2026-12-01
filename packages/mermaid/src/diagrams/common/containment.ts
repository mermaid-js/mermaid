/**
 * True when `parentId` is `childId` itself or one of its descendants, so making `parentId`
 * the parent of `childId` would close a containment cycle.
 */
export const wouldCreateContainmentCycle = (
  childId: string,
  parentId: string,
  getParentId: (id: string) => string | undefined
): boolean => {
  const visited = new Set<string>();
  let currentId: string | undefined = parentId;
  while (currentId !== undefined && !visited.has(currentId)) {
    if (currentId === childId) {
      return true;
    }
    visited.add(currentId);
    currentId = getParentId(currentId);
  }
  return false;
};
