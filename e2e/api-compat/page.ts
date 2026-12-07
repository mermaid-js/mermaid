/**
 * The v13 page script of the API comparison: the public `mermaid` default export on `window`,
 * as the CDN build puts it there, with nothing initialized or registered.
 */
import mermaid from '../../packages/mermaid/src/index.ts';

declare global {
  interface Window {
    mermaid: unknown;
    pageReady: boolean;
  }
}
window.mermaid = mermaid;
window.pageReady = true;
