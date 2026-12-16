/**
 * Stands in for `@mermaid-js/layout-grid`, which is not on every branch: `server.ts` replaces
 * this file with the package's source or the installed package when the target has one.
 * Without it the list is empty, and the examples with `layout: grid` fail the plugin check.
 */
import type mermaid from '../../../packages/mermaid/src/index.ts';

const layouts: Parameters<typeof mermaid.registerLayoutLoaders>[0] = [];
export default layouts;
