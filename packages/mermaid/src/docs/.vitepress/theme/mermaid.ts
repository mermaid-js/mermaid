import mermaid, { type MermaidConfig } from 'mermaid';
import zenuml from '../../../../../mermaid-zenuml/dist/mermaid-zenuml.core.mjs';
import tidyTreeLayout from '../../../../../mermaid-layout-tidy-tree/dist/mermaid-layout-tidy-tree.core.mjs';

const init = Promise.all([
  mermaid.registerExternalDiagrams([zenuml]),
  mermaid.registerLayoutLoaders(tidyTreeLayout),
]);
mermaid.registerIconPacks([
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

export const render = async (id: string, code: string, config: MermaidConfig): Promise<string> => {
  await init;
  // Keep the temporary SVG measurable and out of the page layout.
  const container = document.createElement('div');
  container.style.cssText = 'position: fixed; inset: 0 0 auto; visibility: hidden';
  document.body.append(container);

  try {
    mermaid.initialize(config);
    const { svg } = await mermaid.render(id, code, container);
    return svg;
  } finally {
    container.remove();
  }
};
