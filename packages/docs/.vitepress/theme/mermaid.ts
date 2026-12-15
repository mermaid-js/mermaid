import mermaid, { type MermaidConfig, type RenderResult } from 'mermaid';
import elkLayouts from '@mermaid-js/layout-elk';
import gridLayouts from '@mermaid-js/layout-grid';
import tidyTreeLayouts from '@mermaid-js/layout-tidy-tree';
import { handDrawn } from '@mermaid-js/plugin-hand-drawn';
import { htmlLabels } from '@mermaid-js/plugin-html-labels';
import { icons } from '@mermaid-js/plugin-icons';
import { interactions } from '@mermaid-js/plugin-interactions';
import { math } from '@mermaid-js/plugin-math';

const init = (async () => {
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
    {
      name: 'fa',
      loader: () =>
        fetch('https://unpkg.com/@iconify-json/fa6-solid@1/icons.json').then((res) => res.json()),
    },
    {
      name: 'logos',
      loader: () =>
        fetch('https://unpkg.com/@iconify-json/logos/icons.json').then((res) => res.json()),
    },
    {
      name: 'material-icon-theme',
      loader: () =>
        fetch('https://unpkg.com/@iconify-json/material-icon-theme/icons.json').then((res) =>
          res.json()
        ),
    },
  ]);
})();

export const render = async (
  id: string,
  code: string,
  config: MermaidConfig
): Promise<RenderResult> => {
  await init;
  mermaid.initialize(config);
  return mermaid.render(id, code);
};
