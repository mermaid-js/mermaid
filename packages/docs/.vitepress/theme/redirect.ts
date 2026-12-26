interface Redirect {
  path: string;
  id?: string;
}

/**
 * Extracts the base slug from the old URL.
 * @param link - The old URL.
 */
const getBaseFile = (url: URL): Redirect => {
  const [path = '', params] = url.hash
    .toLowerCase()
    .replace('.md', '')
    .replace(/^#\/?/g, '')
    .replace(/^\.\//g, '')
    .split('?');

  // Find id in params
  const id = params
    ?.split('&')
    .find((param) => param.startsWith('id='))
    ?.split('=')[1];

  return { path, id };
};

/**
 * Used to redirect old (pre-vitepress) documentation pages to corresponding new pages.
 * The key is the old documentation ID, and the value is the new documentation path.
 * No key should be added here as it already has all the old documentation IDs.
 * If you are changing a documentation page, you should update the corresponding value here, and add an entry in the urlRedirectMap below.
 */
export const idRedirectMap: Record<string, string> = {
  // ID of the old documentation page: Path of the new documentation page
  '8.6.0_docs': 'intro/index',
  accessibility: 'intro/syntax-reference',
  breakingchanges: 'config/migration',
  c4c: 'syntax/c4',
  classdiagram: 'syntax/classDiagram',
  configuration: 'config/configuration',
  demos: 'ecosystem/integrations-community',
  development: 'community/contributing',
  directives: 'config/configuration',
  entityrelationshipdiagram: 'syntax/entityRelationshipDiagram',
  examples: 'syntax/all-examples',
  faq: 'intro/syntax-reference',
  flowchart: 'syntax/flowchart',
  gantt: 'syntax/gantt',
  gitgraph: 'syntax/gitgraph',
  integrations: 'ecosystem/integrations-community',
  'language-highlight': 'intro/index',
  markdown: 'intro/index',
  mermaidapi: 'config/usage',
  mermaidcli: 'config/mermaidCLI',
  mindmap: 'syntax/mindmap',
  'more-pages': 'intro/index',
  'n00b-advanced': 'config/configuration',
  'n00b-gettingstarted': 'intro/index',
  'n00b-overview': 'intro/index',
  'n00b-syntaxreference': 'intro/syntax-reference',
  newdiagram: 'community/new-diagram',
  pie: 'syntax/pie',
  plugins: 'config/plugins',
  quickstart: 'intro/index',
  requirementdiagram: 'syntax/requirementDiagram',
  security: 'community/security',
  sequencediagram: 'syntax/sequenceDiagram',
  setup: 'config/usage',
  statediagram: 'syntax/stateDiagram',
  themes: 'config/theming',
  theming: 'config/theming',
  tutorials: 'intro/index',
  upgrading: 'config/migration',
  usage: 'config/usage',
  'user-journey': 'syntax/userJourney',
};

/**
 * Used to redirect pages that have been moved in the vitepress site.
 * No keys should be deleted from here.
 * If you are changing a documentation page, you should update the corresponding value here,
 * and update the entry in the idRedirectMap above if it was present
 * (No need to add new keys in idRedirectMap).
 */
export const urlRedirectMap: Record<string, string> = {
  // Old URL: New URL
  '/misc/faq.html': 'intro/syntax-reference.html',
  '/config/faq.html': 'intro/syntax-reference.html',
  '/config/faq': 'intro/syntax-reference.html',
  '/config/directives.html': 'config/configuration.html',
  '/config/directives': 'config/configuration.html',
  '/config/accessibility.html': 'intro/syntax-reference.html#accessibility',
  '/config/accessibility': 'intro/syntax-reference.html#accessibility',
  '/config/8.6.0_docs.html': 'intro/index.html',
  '/config/8.6.0_docs': 'intro/index.html',
  '/config/icons.html': 'config/plugins.html#icons',
  '/config/icons': 'config/plugins.html#icons',
  '/config/grid.html': 'syntax/grid-layout.html',
  '/config/grid': 'syntax/grid-layout.html',
  '/config/tidy-tree.html': 'config/plugins.html#tidy-tree',
  '/config/tidy-tree': 'config/plugins.html#tidy-tree',
  '/config/layouts.html': 'config/plugins.html#layouts',
  '/config/layouts': 'config/plugins.html#layouts',
  '/syntax/c4c.html': 'syntax/c4.html',
  '/ecosystem/integrations.html': 'ecosystem/integrations-community.html',
  '/ecosystem/showcases.html': 'ecosystem/integrations-community.html#building-an-integration',
  '/ecosystem/integrations-create.html': 'ecosystem/integrations-community.html#building-an-integration',
  '/ecosystem/integrations-create': 'ecosystem/integrations-community.html#building-an-integration',
  '/ecosystem/tutorials.html': 'intro/index.html',
  '/ecosystem/tutorials': 'intro/index.html',
  '/community/intro.html': 'community/contributing.html',
  '/community/intro': 'community/contributing.html',
  '/community/questions-and-suggestions.html': 'community/contributing.html',
  '/community/questions-and-suggestions': 'community/contributing.html',
  '/config/n00b-advanced.html': 'config/configuration.html',
  '/intro/getting-started.html': 'intro/index.html',
  '/intro/getting-started': 'intro/index.html',
  '/intro/installation.html': 'config/packages.html',
  '/intro/installation': 'config/packages.html',
  '/intro/n00b-gettingStarted.html': 'intro/index.html',
  '/intro/n00b-syntaxReference.html': 'intro/syntax-reference.html',
  '/community/n00b-overview.html': 'intro/index.html',
  '/community/newDiagram.html': 'community/new-diagram.html',
  '/community/development.html': 'community/contributing.html#initial-setup',
  '/community/docker-development.html': 'community/contributing.html#initial-setup',
  '/community/code.html': 'community/contributing.html#contributing-code',
  '/community/documentation.html': 'community/contributing.html#contributing-documentation',
  '/syntax/examples.html': 'syntax/all-examples.html',
  '/intro/examples.html': 'syntax/all-examples.html',
  '/intro/examples': 'syntax/all-examples.html',
  '/intro/v13-alpha.html': 'v13/index.html',
  '/intro/v13-alpha': 'v13/index.html',
  '/config/layered.html': 'config/plugins.html#layouts',
  '/config/layered': 'config/plugins.html#layouts',
  '/config/setup/README.html': 'config/usage.html',
  '/config/setup/index.html': 'config/usage.html',
  '/community/e2e-tests.html': 'community/testing.html',
  '/community/e2e-tests': 'community/testing.html',
  '/community/new-diagram-jison.html': 'community/new-diagram-parser.html',
  '/community/new-diagram-jison': 'community/new-diagram-parser.html',
};

/**
 * Sections of a removed page that moved to another page than the rest of it, by the old page
 * (without `.html`) and the old section id. A section that is not listed goes to the page in
 * `urlRedirectMap` and keeps its id.
 */
export const anchorRedirectMap: Record<string, Record<string, string>> = {
  '/intro/installation': {
    'three-ways-to-render': 'config/usage.html#browser-rendering',
    '_1-async-render': 'config/usage.html#_3-raw-svg-mermaid-render',
    '_2-prepare-then-rendersync': 'config/usage.html#synchronous-hosts-preload-prepare-rendersync',
    '_3-preload-then-rendersync': 'config/usage.html#synchronous-hosts-preload-prepare-rendersync',
    'compose-from-base-recipe': 'config/packages.html#using-mermaid-js-mermaid-base',
    'using-mermaid-from-a-cdn': 'config/packages.html#cdn-entry-points',
  },
};

const withoutHtml = (path: string): string => path.replace(/\.html$/, '');

/**
 * `anchorRedirectMap` by the page a reader is on. That is the old page, or the page that
 * replaced it: a host that answers the old URL with an HTTP redirect cannot see the section,
 * and the browser carries it over to the new page.
 */
const movedSections = new Map<string, Record<string, string>>();
/** The page a redirect target names, without its section and without `.html`. */
const targetPage = (target = ''): string => withoutHtml(target.replace(/#.*$/, ''));

for (const [oldPage, sections] of Object.entries(anchorRedirectMap)) {
  const replacement = `/${targetPage(urlRedirectMap[`${oldPage}.html`])}`;
  for (const page of [oldPage, replacement]) {
    movedSections.set(page, { ...movedSections.get(page), ...sections });
  }
}

const getMovedSection = (pathname: string, hash: string): string | undefined => {
  const sections = movedSections.get(withoutHtml(pathname));
  const id = hash.slice(1);
  return sections && Object.hasOwn(sections, id) ? sections[id] : undefined;
};

/** Whole page trees that v13 removed, each with the page that replaces every page in it. */
export const removedPageTrees: Readonly<Record<string, string>> = {
  '/config/setup/': 'config/usage.html',
};

/**
 * Per-definition config schema pages generated for v12, now folded into the single
 * `config/schema-docs/config` reference. Listed explicitly because some
 * `config-defs-*` pages still exist.
 */
export const removedSchemaDocPages: readonly string[] = [
  'config-defs',
  'config-defs-agentflow-diagram-config',
  'config-defs-architecture-diagram-config',
  'config-defs-base-diagram-config',
  'config-defs-block-diagram-config',
  'config-defs-c4-diagram-config',
  'config-defs-class-diagram-config',
  'config-defs-cynefin-diagram-config',
  'config-defs-er-diagram-config',
  'config-defs-event-modeling-diagram-config',
  'config-defs-flowchart-diagram-config',
  'config-defs-font-calculator',
  'config-defs-font-config',
  'config-defs-gantt-diagram-config',
  'config-defs-git-graph-diagram-config',
  'config-defs-grid-layout-config-default',
  'config-defs-grid-placement',
  'config-defs-gridhorizontalalign',
  'config-defs-gridverticalalign',
  'config-defs-ishikawa-diagram-config',
  'config-defs-journey-diagram-config',
  'config-defs-kanban-diagram-config',
  'config-defs-mindmap-diagram-config',
  'config-defs-node-label',
  'config-defs-packet-diagram-config',
  'config-defs-pie-diagram-config',
  'config-defs-quadrant-chart-config',
  'config-defs-radar-diagram-config',
  'config-defs-railroad-diagram-config',
  'config-defs-requirement-diagram-config',
  'config-defs-sankey-diagram-config',
  'config-defs-sankeylabelstyle',
  'config-defs-sankeylabelstyle-metaenum',
  'config-defs-sankeylinkcolor',
  'config-defs-sankeylinkcolor-metaenum',
  'config-defs-sankeynodealignment',
  'config-defs-sankeynodealignment-metaenum',
  'config-defs-sequence-diagram-config',
  'config-defs-state-diagram-config',
  'config-defs-swimlane-diagram-config',
  'config-defs-timeline-diagram-config',
  'config-defs-treeview-diagram-config',
  'config-defs-usecase-diagram-config',
  'config-defs-venn-diagram-config',
  'config-defs-wardley-diagram-config',
  'config-defs-xychart-axis-config',
  'config-defs-xychart-config',
];

const schemaDocsPrefix = '/config/schema-docs/';

/**
 * Redirects for whole generated page trees removed in v13 (v12 generated API pages
 * and per-definition config schema pages).
 */
const getGeneratedPageRedirect = (pathname: string): string | undefined => {
  const page = withoutHtml(pathname);
  const tree = Object.keys(removedPageTrees).find((prefix) => page.startsWith(prefix));
  if (tree) {
    return removedPageTrees[tree];
  }
  if (
    page.startsWith(schemaDocsPrefix) &&
    removedSchemaDocPages.includes(page.slice(schemaDocsPrefix.length))
  ) {
    return 'config/schema-docs/config.html';
  }
};

/**
 *
 * @param link - The old documentation URL.
 * @param base - The site's base path, e.g. `/open-source/`.
 * @returns The new documentation path, relative to the base.
 */
export const getRedirect = (url: URL, base = '/'): string | undefined => {
  const pathname = url.pathname.startsWith(base)
    ? `/${url.pathname.slice(base.length)}`
    : url.pathname;

  const movedSection = getMovedSection(pathname, url.hash);
  if (movedSection) {
    return movedSection;
  }

  // Redirects for deprecated vitepress URLs
  const target = Object.hasOwn(urlRedirectMap, pathname) ? urlRedirectMap[pathname] : undefined;
  if (target !== undefined) {
    // A target that names its own section keeps it: the old page's anchors do not exist there.
    return target.includes('#') ? target : `${target}${url.hash}`;
  }

  const generatedPageRedirect = getGeneratedPageRedirect(pathname);
  if (generatedPageRedirect) {
    return generatedPageRedirect;
  }

  // Bare legacy IDs belong to the old site entry point. A page's own
  // #configuration, #examples, etc. must remain in-page links.
  if (
    !url.hash.startsWith('#/') &&
    !['/', '/index.html', '/mermaid/', '/mermaid/index.html'].includes(pathname)
  ) {
    return;
  }

  const { path, id } = getBaseFile(url);
  if (path in idRedirectMap) {
    return `${idRedirectMap[path]}.html${id ? `#${id}` : ''}`;
  }
};

// cspell:ignore sankeylabelstyle, sankeylinkcolor, sankeynodealignment, gridhorizontalalign, gridverticalalign, metaenum, mermaidapi, breakingchanges, classdiagram, entityrelationshipdiagram, mermaidapi, mermaidcli, gettingstarted, syntaxreference, newdiagram, requirementdiagram, sequencediagram
