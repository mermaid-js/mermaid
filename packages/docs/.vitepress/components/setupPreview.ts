/// <reference types="vite/client" />
import { createMermaid } from 'mermaid';
import { createMermaid as createBaseMermaid } from '@mermaid-js/mermaid-base';
import { icons } from '@mermaid-js/plugin-icons';
import { math } from '@mermaid-js/plugin-math';
import { handDrawn } from '@mermaid-js/plugin-hand-drawn';
import { interactions } from '@mermaid-js/plugin-interactions';
import { htmlLabels } from '@mermaid-js/plugin-html-labels';
import elkLayouts from '@mermaid-js/layout-elk';
import gridLayouts from '@mermaid-js/layout-grid';
import tidyTreeLayouts from '@mermaid-js/layout-tidy-tree';
import type { DiagramOption } from './setupOptions.js';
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

type Module = Record<string, unknown>;

// Every diagram package's entry and text renderer, loaded when a Custom setup names the package.
// A dynamic `import()` of a computed package name is not something the bundler can follow.
const entries = import.meta.glob<Module>('../../../diagram-*/src/index.ts');
const asciiEntries = import.meta.glob<Module>('../../../diagram-*/src/ascii.ts');

const sourceOf = (d: DiagramOption, file: string) =>
  `../../../${d.pkg.slice('@mermaid-js/'.length)}/src/${file}`;

/** The plugin a Custom setup registers for a diagram type, as the copied snippet writes it. */
async function customDiagram(d: DiagramOption, ascii: boolean): Promise<unknown> {
  const loader = entries[sourceOf(d, 'index.ts')];
  if (!loader) throw new Error(`No source entry for ${d.pkg}`);
  if (!ascii) return { id: d.id, loader };
  const diagram = (await loader())[d.exportName];
  const asciiLoader = d.supportsAscii ? asciiEntries[sourceOf(d, 'ascii.ts')] : undefined;
  if (!asciiLoader) return diagram;
  return { ...(diagram as object), ascii: (await asciiLoader()).ascii };
}

/**
 * The instance the setup creates. Custom is `@mermaid-js/mermaid-base` with only the chosen
 * diagram types, so the preview shows what that setup draws and what it does not, such as
 * swimlane lanes, which only Standard and All-in-one load.
 */
async function createInstance(options: Setup) {
  const extras = options.plugins.map(({ symbol }) => plugins[symbol]);
  if (options.max || options.diagrams.length === 0) {
    const instance = createMermaid();
    await instance.registerPlugins(extras);
    return instance;
  }
  const instance = createBaseMermaid();
  const chosen = await Promise.all(options.diagrams.map((d) => customDiagram(d, options.ascii)));
  await instance.registerPlugins([...chosen, ...extras] as never);
  return instance;
}

export async function renderSetup(source: string, options: Setup, dark: boolean) {
  // A new instance keeps the example isolated from diagrams rendered by the documentation theme.
  const instance = await createInstance(options);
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
    const { text, warnings } = await instance.render('setup-preview', source, { format: 'ascii' });
    return { text, svg: '', bindFunctions: undefined, warnings: warnings.map((w) => w.code) };
  }
  const { svg, bindFunctions, warnings } = await instance.render('setup-preview', source);
  return { svg, bindFunctions, text: '', warnings: warnings.map((w) => w.code) };
}
