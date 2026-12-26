import type { PackagePeers } from '../packagePeersLoader.js';
import type { DiagramOption, Feature } from './setupOptions.js';

export interface Setup {
  max: boolean;
  node: boolean;
  diagrams: DiagramOption[];
  plugins: Feature[];
  layout: string;
  ascii: boolean;
}

function packageName({ max, diagrams }: Setup) {
  if (max) return '@mermaid-js/mermaid-max';
  return diagrams.length ? '@mermaid-js/mermaid-base' : 'mermaid';
}

export function withIcons(options: Setup) {
  return options.max || options.plugins.some((plugin) => plugin.id === 'icons');
}

/** The packages and every peer they need, each once, the peers after what was asked for. */
function withPeers(packages: readonly string[], peers: PackagePeers): string[] {
  const all = [...packages];
  // `all` grows while it is read, so the peers of a peer are added too.
  for (const pkg of all) {
    for (const peer of peers[pkg] ?? []) {
      if (!all.includes(peer)) all.push(peer);
    }
  }
  return all;
}

/**
 * The install command. `peers` are the packages' required peers: Yarn does not install them by
 * itself and, with Plug'n'Play, refuses to resolve a peer the project does not list. npm, pnpm
 * and bun install them.
 */
export function installCommand(manager: string, options: Setup, peers: PackagePeers = {}) {
  const packages = [packageName(options), ...options.diagrams.map((d) => d.pkg)];
  if (!options.max) packages.push(...options.plugins.map((p) => p.pkg));
  const needed = manager === 'yarn' ? withPeers(packages, peers) : packages;
  if (withIcons(options)) needed.push('@iconify-json/fa6-solid');
  return [manager, manager === 'npm' ? 'install' : 'add', ...needed].join(' ');
}

export function configuration({ max, plugins, layout, node, diagrams }: Setup) {
  const has = (id: string) => plugins.some((p) => p.id === id);
  return {
    ...(!node && !diagrams.length && { startOnLoad: false }),
    // `look: 'handDrawn'` is v12's spelling, kept as an alias (D153).
    ...(has('hand-drawn') && { handDrawn: true }),
    // HTML labels default to on when registered explicitly, but off in Max.
    ...(max && has('html-labels') && { htmlLabels: true }),
    ...(layout && { layout }),
  };
}

function customDiagram(d: DiagramOption, ascii: boolean) {
  if (!ascii) return "{ id: '" + d.id + "', loader: () => import('" + d.pkg + "') }";
  return d.supportsAscii
    ? '{ ...' + d.exportName + ', ascii: ' + d.exportName + 'Ascii }'
    : d.exportName;
}

function imports(options: Setup) {
  const { diagrams, node, max, plugins, ascii } = options;
  const binding = node ? '{ createMermaid }' : 'mermaid';
  const lines = ['import ' + binding + " from '" + packageName(options) + "';"];
  if (!max) lines.push(...plugins.map((plugin) => plugin.importStmt));
  if (ascii) {
    for (const d of diagrams) {
      lines.push('import { ' + d.exportName + " } from '" + d.pkg + "';");
      if (d.supportsAscii)
        lines.push('import { ascii as ' + d.exportName + "Ascii } from '" + d.pkg + "/ascii';");
    }
  }
  return lines;
}

export function createSnippet(options: Setup, source: string) {
  const { diagrams, node, max, plugins, ascii } = options;
  const lines = [...imports(options), ''];
  if (node) lines.push('const mermaid = createMermaid();', '');
  if (diagrams.length) {
    lines.push(
      'await mermaid.registerPlugins([',
      ...diagrams.map((d) => '  ' + customDiagram(d, ascii) + ','),
      ...(max ? [] : plugins.map((p) => '  ' + p.symbol + ',')),
      ']);',
      ''
    );
  } else if (!max && plugins.length) {
    lines.push('await mermaid.registerPlugins([' + plugins.map((p) => p.symbol).join(', ') + ']);');
  }
  if (withIcons(options)) {
    lines.push(
      'mermaid.registerIconPacks([{',
      "  name: 'fa',",
      "  loader: () => import('@iconify-json/fa6-solid').then(m => m.icons)",
      '}]);',
      ''
    );
  }
  const config = Object.entries(configuration(options));
  if (config.length) {
    const values = config.map(
      ([key, value]) => key + ': ' + JSON.stringify(value).replaceAll('"', "'")
    );
    lines.push('mermaid.initialize({ ' + values.join(', ') + ' });', '');
  }
  lines.push(
    'const source = `' +
      source.replaceAll('\\', '\\\\').replaceAll('`', '\\`').replaceAll('${', '\\${') +
      '`;',
    ''
  );
  if (ascii) {
    lines.push(
      "const { text } = await mermaid.render('demo', source, { format: 'ascii' });",
      'console.log(text);'
    );
  } else if (node) {
    lines.push("const { svg } = await mermaid.render('demo', source);", 'console.log(svg);');
  } else {
    lines.push(
      '// In your HTML, put <div id="diagram"></div> where the diagram should appear.',
      "const el = document.getElementById('diagram')!;",
      'await mermaid.mount(el, source).ready;'
    );
  }
  return lines.join('\n');
}
