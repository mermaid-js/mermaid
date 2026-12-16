import { getDiagramRoot } from '../utils/diagramRoot.js';

/**
 * @param {string} id
 * @param {string | undefined} securityLevel
 * @returns {import('../diagram-api/types.js').SVG}
 */
export const getDiagramElement = (id, securityLevel) => {
  const { root } = getDiagramRoot(id, securityLevel);
  const svg = /** @type {import('../diagram-api/types.js').SVG} */ (root.select(`[id="${id}"]`));

  // Run the renderer. This is what draws the final graph.

  return svg;
};
