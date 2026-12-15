import type { MermaidConfig, RenderResult } from 'mermaid';
import { lazyOnce } from './lazyOnce.js';

const iconPack = (url: string) => () => fetch(url).then((res) => res.json());

/**
 * Mermaid with the plugins and layouts the examples use. Loaded on the first render, so a
 * page without a diagram in view does not download it: this module is part of the theme
 * chunk that every page loads (#9309).
 */
const loadMermaid = lazyOnce(async () => {
  const [
    { default: mermaid },
    { default: elkLayouts },
    { default: gridLayouts },
    { default: tidyTreeLayouts },
    { handDrawn },
    { htmlLabels },
    { icons },
    { interactions },
    { math },
  ] = await Promise.all([
    import('mermaid'),
    import('@mermaid-js/layout-elk'),
    import('@mermaid-js/layout-grid'),
    import('@mermaid-js/layout-tidy-tree'),
    import('@mermaid-js/plugin-hand-drawn'),
    import('@mermaid-js/plugin-html-labels'),
    import('@mermaid-js/plugin-icons'),
    import('@mermaid-js/plugin-interactions'),
    import('@mermaid-js/plugin-math'),
  ]);
  await mermaid.registerPlugins([
    handDrawn,
    htmlLabels,
    icons,
    interactions,
    math,
    elkLayouts,
    gridLayouts,
    tidyTreeLayouts,
  ]);
  mermaid.registerIconPacks([
    { name: 'fa', loader: iconPack('https://unpkg.com/@iconify-json/fa6-solid@1/icons.json') },
    { name: 'logos', loader: iconPack('https://unpkg.com/@iconify-json/logos/icons.json') },
    {
      name: 'material-icon-theme',
      loader: iconPack('https://unpkg.com/@iconify-json/material-icon-theme/icons.json'),
    },
  ]);
  return mermaid;
});

export const render = async (
  id: string,
  code: string,
  config: MermaidConfig
): Promise<RenderResult> => {
  const mermaid = await loadMermaid();
  mermaid.initialize(config);
  return mermaid.render(id, code);
};
