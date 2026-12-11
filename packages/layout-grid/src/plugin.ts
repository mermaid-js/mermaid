/**
 * The eager module of the package's `layout` manifest (`"config": "./dist/plugin.js"`, D177):
 * discovery imports it when it finds the package, before any diagram names `grid`. It exports
 * only the `grid` config fragment (D153), without importing the layout engine.
 */
export { configFragment as config } from './generated/config-fragment.ts';
