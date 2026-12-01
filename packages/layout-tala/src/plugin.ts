// Mermaid's own code, under the MIT License: see the NOTICE file.

/**
 * The eager module of the package's `layout` manifest (`"config": "./dist/plugin.js"`, D177):
 * discovery imports it when it finds the package, before any diagram names `tala`. It is as
 * small as the entry: the `tala` config fragment (D153) and the package's extension (its
 * warnings). The engine loads only when a diagram names the layout.
 */
export { configFragment as config } from './generated/config-fragment.ts';
export { talaExtension as extension } from './index.ts';
