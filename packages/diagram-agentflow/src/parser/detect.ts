/**
 * v12's detector (`afDetector.ts`, mermaid 12.4.0), on the text the pipeline hands `detector`
 * (front matter, directives and comments already removed): `agentflow`, or its alias
 * `agentflow-beta`, before a blank, a `;` or the end. A word boundary is not enough: it would
 * take `agentflow-alpha`. Shared by the plugin and the language facet.
 */
const AGENTFLOW_DETECT = /^\s*agentflow(?:-beta)?(?=\s|;|$)/;

/** Whether `text` is an agentflow (v12's detector). */
export const detectAgentflow = (text: string): boolean => AGENTFLOW_DETECT.test(text);
