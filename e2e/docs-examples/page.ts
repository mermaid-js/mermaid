/**
 * The page script for the docs-examples suite (test plan mermaid-js/mermaid#9239, chapter 8):
 * mermaid with the plugins and layouts the docs site registers (`packages/docs/.vitepress/
 * theme/mermaid.ts` on `develop`), so an example renders as the site renders it. The icon
 * packs are the dev explorer's local copies, so a run needs no network.
 */
import mermaid from '../../packages/mermaid/src/index.ts';
import elkLayouts from '../../packages/layout-elk/src/index.ts';
// Not on every branch, so resolved by `server.ts`: the source or the installed package when
// there is one, else an empty list, and the examples that need it fail the plugin check.
import gridLayouts from 'docs-examples:layout-grid';
import tidyTreeLayouts from '../../packages/layout-tidy-tree/src/index.ts';
import { handDrawn } from '../../packages/plugin-hand-drawn/src/index.ts';
import { htmlLabels } from '../../packages/plugin-html-labels/src/index.ts';
import { icons } from '../../packages/plugin-icons/src/index.ts';
import { interactions } from '../../packages/plugin-interactions/src/index.ts';
import { math } from '../../packages/plugin-math/src/index.ts';
import { iconPacks } from '../../packages/dev/src/icon-packs.ts';

declare global {
  interface Window {
    mermaid: typeof mermaid;
    pageReady: boolean;
  }
}

// The docs site calls `registerPlugins`, which this branch does not have yet; these are the
// calls it makes.
mermaid.registerLayoutLoaders([...elkLayouts, ...gridLayouts, ...tidyTreeLayouts]);
mermaid.registerIconPacks(iconPacks);
await mermaid.registerExternalDiagrams([handDrawn, htmlLabels, icons, interactions, math]);
window.mermaid = mermaid;
window.pageReady = true;
