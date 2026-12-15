import { createMermaid } from 'mermaid';
import { icons } from '@mermaid-js/plugin-icons';
import { math } from '@mermaid-js/plugin-math';
import { handDrawn } from '@mermaid-js/plugin-hand-drawn';
import { interactions } from '@mermaid-js/plugin-interactions';
import { htmlLabels } from '@mermaid-js/plugin-html-labels';
import elkLayouts from '@mermaid-js/layout-elk';
import gridLayouts from '@mermaid-js/layout-grid';
import tidyTreeLayouts from '@mermaid-js/layout-tidy-tree';
import { configuration, withIcons, type Setup } from './setupSnippet.js';

const plugins = {
  icons,
  math,
  handDrawn,
  interactions,
  htmlLabels,
  elkLayouts,
  gridLayouts,
  tidyTreeLayouts,
};

export async function renderSetup(source: string, options: Setup, dark: boolean) {
  // Keep the example isolated from diagrams rendered by the documentation theme.
  const instance = createMermaid();
  await instance.registerPlugins(options.plugins.map(({ symbol }) => plugins[symbol]));
  if (withIcons(options)) {
    instance.registerIconPacks([
      {
        name: 'fa',
        loader: () => import('@iconify-json/fa6-solid').then((m) => m.icons),
      },
    ]);
  }
  instance.initialize({
    ...configuration(options),
    startOnLoad: false,
    ...(dark ? { theme: 'dark' as const } : {}),
  });
  if (options.ascii) {
    const { text } = await instance.render('setup-preview', source, { format: 'ascii' });
    return { text, svg: '', bindFunctions: undefined };
  }
  const { svg, bindFunctions } = await instance.render('setup-preview', source);
  return { svg, bindFunctions, text: '' };
}
