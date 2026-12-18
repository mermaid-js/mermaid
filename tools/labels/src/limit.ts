/**
 * The family limit (D954): an issue or PR carries at most four labels of the diagram, plugin and
 * area families each. From the fifth on, the family's `several` label replaces them, silently.
 * The limits here are the labels file's; a spec keeps the two equal, because the workflow runs
 * this file without an install and so cannot read the YAML.
 */
export const LIMITS: ReadonlyMap<string, number> = new Map([
  ['diagram', 4],
  ['plugin', 4],
  ['area', 4],
]);

export interface Collapse {
  readonly remove: readonly string[];
  readonly add: readonly string[];
}

/** The labels to take off and put on so that no family is over its limit. */
export function collapse(labels: readonly string[], limits = LIMITS): Collapse {
  const remove: string[] = [];
  const add: string[] = [];
  for (const [family, limit] of limits) {
    const several = `${family}: several`;
    const values = labels.filter((l) => l.startsWith(`${family}: `) && l !== several);
    if (values.length <= limit) continue;
    remove.push(...values);
    if (!labels.includes(several)) add.push(several);
  }
  return { remove, add };
}
