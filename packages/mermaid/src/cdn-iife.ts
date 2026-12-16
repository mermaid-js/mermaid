/**
 * The CDN build's classic single-file entry (D912, amending D162; D163, D167), bundled to
 * `dist/mermaid.js` and `dist/mermaid.min.js` as self-contained IIFEs holding every first-party
 * diagram type and loading nothing later. Sets `globalThis.mermaid`, leaves `startOnLoad` on,
 * and connects the `globalThis.mermaidPlugins` queue.
 */
import mermaid from './index.ts';
import { registerCdnGlobal } from '@mermaid-js/mermaid-base/internal';

registerCdnGlobal(mermaid);
