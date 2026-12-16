/** Flowchart's outline case (`OUTLINE_CASES`, D302, #340). */
import { flowchart } from '@mermaid-js/diagram-flowchart';
import type { OutlineCase } from '../outline-cases.ts';

export const outline: OutlineCase = {
  plugin: flowchart as unknown as OutlineCase['plugin'],
  dirs: ['flowchart'],
  roles: ['node', 'part', 'divider', 'mark', 'group', 'edge', 'label'],
  // Step-animation marks (D948, v12.3.0 `edgeStepAnimation.ts`): the highlight overlay, travelling
  // dot, and step-number badge circle are animation/UI overlays (carrying `<animate>`/`<animateMotion>`
  // children or solid UI fills) that v12 never sketched through roughjs.
  plain: [
    /<path class="edge-step-highlight"[^>]*>/g,
    /<circle class="edge-step-dot"[^>]*>/g,
    /<g class="edge-step-badge"[^>]*><(?:circle|rect) [^>]*\/>/g,
  ],
};
