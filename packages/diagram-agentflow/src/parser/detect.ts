/**
 * v12's detector (`afDetector.ts`, 12.4.0), on the text the pipeline hands `detector` (front matter,
 * directives and comments already removed). Shared by the plugin and the language facet. The header
 * is `agentflow`, with `agentflow-beta` as its alias; a blank, `;` or the end must follow it,
 * which a word boundary does not say (`agentflow-alpha` is no agentflow).
 */
const AGENTFLOW_DETECT = /^\s*agentflow(?:-beta)?(?=\s|;|$)/;

/** Whether `text` is an agentflow (v12's detector). */
export const detectAgentflow = (text: string): boolean => AGENTFLOW_DETECT.test(text);
