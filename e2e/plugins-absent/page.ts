/**
 * The page script for the optional-plugins suite (mermaid-js/mermaid-v13#1636): the public
 * `mermaid` API with nothing registered, and each optional plugin, for a spec to register.
 */
import mermaid from '../../packages/mermaid/src/index.ts';
import elkLayouts from '../../packages/layout-elk/src/index.ts';
import { handDrawn } from '../../packages/plugin-hand-drawn/src/index.ts';
import { htmlLabels } from '../../packages/plugin-html-labels/src/index.ts';
import { icons } from '../../packages/plugin-icons/src/index.ts';
import { math } from '../../packages/plugin-math/src/index.ts';
import { iconPacks } from '../../packages/dev/src/icon-packs.ts';

const plugins = { handDrawn, htmlLabels, icons, math, elkLayouts, iconPacks };

declare global {
  interface Window {
    mermaid: typeof mermaid;
    plugins: typeof plugins;
    pageReady: boolean;
  }
}
window.mermaid = mermaid;
window.plugins = plugins;
window.pageReady = true;
