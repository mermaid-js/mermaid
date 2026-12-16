/**
 * The layouts the page imports as `docs-examples:<name>` (`target.ts`, `server.ts`): a list
 * of layout loaders, empty when the target does not have the package.
 */
declare module 'docs-examples:layout-grid' {
  import type { LayoutLoader } from '../../packages/mermaid/src/index.ts';
  const layouts: readonly LayoutLoader[];
  export default layouts;
}
