/**
 * The eager module of the package's `layout` manifest (`"config": "./dist/plugin.js"`, D177):
 * discovery imports it when it finds the package, before any diagram names `tidy-tree`. It
 * exports only the `tidyTree` config fragment (D153) and the package's extension, without
 * importing the layout engine.
 */
export { configFragment as config } from './generated/config-fragment.ts';
export { tidyTreeExtension as extension } from './index.ts';
