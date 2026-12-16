import { getConfig } from '../diagram-api/diagramAPI.js';
import type { SVG } from '../diagram-api/types.js';
import { getDiagramRoot } from '../utils/diagramRoot.js';

/**
 * Selects the SVG element using {@link id}.
 *
 * @param id - The diagram ID.
 * @returns The selected {@link SVG} element using {@link id}.
 */
export const selectSvgElement = (id: string): SVG => {
  const { securityLevel } = getConfig();
  const { root } = getDiagramRoot(id, securityLevel);
  const svg: SVG = root.select(`#${id}`);
  return svg;
};
