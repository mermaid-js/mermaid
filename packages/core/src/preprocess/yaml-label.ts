/**
 * The label range (D944) of a value written in YAML: `@{ label: … }` shape data, a sequence
 * participant's `alias`, a kanban card's `label`.
 */
import { labelRangeIn } from '../parser-kit/ast.ts';
import type { Range } from '../parser-kit/positions.ts';
import type { YamlNode, YamlScalarNode } from './yaml-nodes.ts';

type MapRange = (r: Range) => Range | null | undefined;
const same: MapRange = (r) => r;

/**
 * The label range of the value of `key` in the YAML mapping `root`, read in tree mode: a plain
 * or quoted scalar without its quotes. `undefined` for a missing key, an empty value, a block
 * scalar or a collection. `at` maps a range of the YAML text to `src`; leave it out when the
 * YAML was read where it stands in `src`.
 */
export function yamlLabelRange(
  src: string,
  root: YamlNode | null | undefined,
  key: string,
  at = same
): Range | undefined {
  const value = root?.kind === 'map' ? root.pairs.find((p) => p.key === key)?.value : undefined;
  if (value?.kind !== 'scalar' || value.value === null || value.value === '') return undefined;
  return scalarLabel(src, value, at);
}

function scalarLabel(src: string, value: YamlScalarNode, at: MapRange): Range | undefined {
  if (value.style === 'literal' || value.style === 'folded') return undefined;
  const r = at(value.range);
  if (!r) return undefined;
  return labelRangeIn(src, value.style === 'single' ? { start: r.start + 1, end: r.end - 1 } : r);
}
