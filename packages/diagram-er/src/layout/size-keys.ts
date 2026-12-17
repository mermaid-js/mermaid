// How the ER graph builder reads its px size keys, per unit profile (D118, D124, D921).
import type { UnitProfile } from '@mermaid-js/core/layout';
import type { ConfigLength } from '@mermaid-js/shared/config/readers';
import { erConfigDefaults } from '../generated/config-defaults.ts';

/**
 * The px between entities on one rank when `er.nodeSpacing` is not set: what mermaid 12 draws,
 * whose runtime does not read the key (D921).
 */
export const V12_NODE_GAP = 40;

/**
 * A px size key as the builder reads it; `undefined` takes the unit profile's own value. The
 * resolved config already carries the section defaults, so a value equal to the generated
 * default counts as not set (D124).
 *
 * In cells only a value the author set converts (D118). In px every value counts, except that
 * a `nodeSpacing` that is not set is {@link V12_NODE_GAP} (D921).
 */
export function sizeKey(
  units: UnitProfile,
  length: ConfigLength,
  key: 'nodeSpacing' | 'rankSpacing' | 'minEntityWidth'
): number | undefined {
  const px = length(key);
  const unset = px === undefined || px === erConfigDefaults[key];
  if (units.grid !== undefined) return unset ? undefined : px;
  return unset && key === 'nodeSpacing' ? V12_NODE_GAP : px;
}
