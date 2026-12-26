/**
 * Text that stands in for interactive components in the llms export (`llmsTxt.ts`): a Markdown
 * reader cannot use a picker or a live demo, so it gets what they say (#9309).
 */
import { features } from './components/setupOptions.js';
import type { DiagramOption } from './components/setupOptions.js';
import { createSnippet, installCommand } from './components/setupSnippet.js';
import type { Setup } from './components/setupSnippet.js';
import { htmlToMarkdown } from './htmlToMarkdown.js';
import type { PackagePeers } from './packagePeersLoader.js';

const MANAGERS = ['npm', 'pnpm', 'yarn', 'bun'];
const SOURCE = 'flowchart LR\n  A --> B';

const fence = (language: string, code: string): string => `\`\`\`${language}\n${code}\n\`\`\``;

const choice = (title: string, note: string, setup: Setup, peers: PackagePeers): string =>
  [
    `**${title}.** ${note}`,
    fence('bash', MANAGERS.map((manager) => installCommand(manager, setup, peers)).join('\n')),
    fence('js', createSnippet(setup, SOURCE)),
  ].join('\n\n');

/**
 * The choices of the setup picker (`PluginPicker.vue`) as text: the three packages, each with
 * its install command per package manager and the code that renders a diagram. The commands
 * and the code come from the functions the picker itself uses.
 */
export const installChoicesMarkdown = (diagrams: DiagramOption[], peers: PackagePeers): string => {
  const standard: Setup = {
    max: false,
    node: false,
    ascii: false,
    layout: '',
    diagrams: [],
    plugins: [],
  };
  const flowchart = diagrams.filter((diagram) => diagram.id === 'flowchart');
  const plugins = features
    .map((feature) => `- \`${feature.pkg}\`: ${feature.description}`)
    .join('\n');
  return [
    'Mermaid v13 comes as three packages. Pick one:',
    choice('Standard (`mermaid`)', 'All diagram types, each loaded on demand.', standard, peers),
    choice(
      'All-in-one (`@mermaid-js/mermaid-max`)',
      'All diagram types, plugins and layouts in one package.',
      { ...standard, max: true },
      peers
    ),
    choice(
      'Custom (`@mermaid-js/mermaid-base`)',
      'Only the diagram types you register. This example registers the flowchart; add one `@mermaid-js/diagram-<type>` package per type.',
      { ...standard, diagrams: flowchart },
      peers
    ),
    `With Standard and Custom, plugins and layouts are separate packages that you install and pass to \`mermaid.registerPlugins()\`:\n\n${plugins}`,
  ].join('\n\n');
};

/**
 * The text of a v12 to v13 demo page (`V13Demo.vue`), read from the page as it was built. The
 * live comparisons are left out: they only exist in a browser.
 */
export const v13DemoMarkdown = (builtHtml: string, origin: string): string => {
  const text = htmlToMarkdown(builtHtml, { rootClass: 'v13-demo', origin });
  if (text === '') {
    throw new Error('llms.txt: the built v13 demo page has no text to export');
  }
  return `${text}\n\nThis page is interactive on the docs site: it renders the same source with both versions side by side. The text above is what the page states.`;
};
