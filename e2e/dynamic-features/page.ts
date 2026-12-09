/**
 * The v13 page script of the dynamic-features comparison: the public `mermaid` default export
 * on `window`, as the CDN build puts it there. v12 has click callbacks, HTML labels and icon
 * drawing built in; v13 has them in three plugins, which the page registers as an app does, so
 * both pages can do the same things. Nothing is initialized: each scenario sets its own `securityLevel`.
 */
import mermaid from '../../packages/mermaid/src/index.ts';
import { htmlLabels } from '../../packages/plugin-html-labels/src/index.ts';
import { icons } from '../../packages/plugin-icons/src/index.ts';
import { interactions } from '../../packages/plugin-interactions/src/index.ts';

declare global {
  interface Window {
    mermaid: unknown;
    pageReady: boolean;
  }
}
await mermaid.registerExternalDiagrams([interactions, htmlLabels, icons]);
window.mermaid = mermaid;
window.pageReady = true;
