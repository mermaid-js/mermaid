import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { MarkdownOptions } from 'vitepress';
import { defineConfig } from 'vitepress';
import packageJson from '../../mermaid/package.json' with { type: 'json' };
import { betaSyntaxPages } from './betaDiagrams.js';
import { writeLlmsFiles } from './llmsTxt.js';
import { getHeaderLogo, getHeaderLogoLink, withConditionalHomeNav } from './headerDomainRules.js';
import { applyHomePageHeroCopy } from './homepageHeroCopy.js';
import MermaidExample from './mermaid-markdown-all.js';
import { netlifyRedirects } from './netlifyRedirects.js';
import { addNoindex, isNoindexPage } from './noindexPages.js';
import { addPageMetadata } from './pageMetadata.js';
import { withSearchContent } from './searchContent.js';
import { getDocsHostname, getSiteBase, getSiteUrl } from './siteUrl.js';
import v13SiteData from '../public/v13-demo/site-data.json' with { type: 'json' };
import { assertHeadline } from './v13Demo.js';
import { getArchivedVersionNavItems, getArchivedVersionSidebarItems } from './versionedDocs.js';

const siteUrl = getSiteUrl();

// The v12 to v13 demo may not claim a bigger speed-up than its data file holds: fail the build.
assertHeadline(v13SiteData.speed);

const allMarkdownTransformers: MarkdownOptions = {
  // the shiki theme to highlight code blocks
  theme: {
    light: 'github-light',
    dark: 'github-dark',
  },

  config: (md) => {
    MermaidExample(md);
  },
};

export default defineConfig({
  lang: 'en-US',
  title: 'Mermaid',
  description: 'Create diagrams and visualizations using text and code.',
  base: getSiteBase(siteUrl),
  // Under node_modules, so the repository's checks that walk the tree (licences, D818) never
  // read Vite's pre-bundled dependencies.
  cacheDir: './node_modules/.vitepress-cache',
  markdown: allMarkdownTransformers,
  sitemap: {
    hostname: siteUrl,
    transformItems: (items) => items.filter((item) => !isNoindexPage(item.url)),
  },
  buildEnd: ({ srcDir, outDir }) => {
    writeLlmsFiles(sidebarAll(), srcDir, outDir, siteUrl);
    // Netlify reads `_redirects` from the root of the published folder: `scripts/editor.bash`
    // appends this file to the one there. Other hosts ignore it.
    writeFileSync(join(outDir, '_redirects'), netlifyRedirects(getSiteBase(siteUrl)));
    writeFileSync(
      join(outDir, 'robots.txt'),
      `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}sitemap.xml\n`
    );
  },
  ignoreDeadLinks: [
    // ignore all localhost links
    /^https?:\/\/localhost/,
  ],
  transformPageData: (pageData, { siteConfig }) => {
    const rawMarkdown = pageData.description
      ? ''
      : readFileSync(join(siteConfig.srcDir, pageData.relativePath), 'utf8');
    addPageMetadata(pageData, rawMarkdown, siteConfig.site.description, siteUrl);
    applyHomePageHeroCopy(pageData, getDocsHostname());
    addNoindex(pageData);
  },
  head: [
    ['link', { rel: 'icon', type: 'image/x-icon', href: `${getSiteBase(siteUrl)}favicon.ico` }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:image', content: `${siteUrl}mermaid-logo-horizontal.png` }],
    ['meta', { property: 'og:image:width', content: '1200' }],
    ['meta', { property: 'og:image:height', content: '630' }],
  ],
  themeConfig: {
    logo: getHeaderLogo(getDocsHostname()),
    logoLink: getHeaderLogoLink(getDocsHostname()),
    search: {
      provider: 'local',
      options: {
        // The reference and the gallery render through Vue: give the index their content.
        _render: (source, env, md) => {
          const { relativePath } = env as { relativePath?: string };
          const html = md.render(withSearchContent(source, relativePath), env);
          // Rendering is what reads the front matter into `env`.
          const { frontmatter } = env as { frontmatter?: { search?: boolean } };
          return frontmatter?.search === false ? '' : html;
        },
      },
    },
    nav: nav(),
    editLink: {
      pattern: ({ filePath, frontmatter }) => {
        if (typeof frontmatter.editLink === 'string') {
          return frontmatter.editLink;
        }
        return `https://github.com/mermaid-js/mermaid/edit/develop/packages/docs/${filePath}`;
      },
      text: 'Edit this page on GitHub',
    },
    sidebarMenuLabel: 'Documentation',
    sidebar: {
      '/': sidebarAll(),
    },
    outline: {
      level: [2, 3],
    },
    socialLinks: [
      { icon: 'github', link: 'https://github.com/mermaid-js/mermaid' },
      {
        icon: 'discord',
        link: 'https://discord.gg/sKeNQX4Wtj',
      },
      {
        icon: {
          svg: '<svg id="Layer_1" data-name="Layer 1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 490.16 490.16"><defs><mask id="Mask"><rect x="0" y="0" width="490.16" height="490.16" fill="white" /><path fill="black" d="M407.48,111.18A165.2,165.2,0,0,0,245.08,220,165.2,165.2,0,0,0,82.68,111.18a165.5,165.5,0,0,0,72.06,143.64,88.81,88.81,0,0,1,38.53,73.45v50.86H296.9V328.27a88.8,88.8,0,0,1,38.52-73.45,165.41,165.41,0,0,0,72.06-143.64Z"/><path fill="black" d="M160.63,328.27a56.09,56.09,0,0,0-24.27-46.49,198.74,198.74,0,0,1-28.54-23.66A196.87,196.87,0,0,1,82.53,227V379.13h78.1Z"/><path fill="black" d="M329.53,328.27a56.09,56.09,0,0,1,24.27-46.49,198.74,198.74,0,0,0,28.54-23.66A196.87,196.87,0,0,0,407.63,227V379.13h-78.1Z"/></mask><style>.cls-1{fill:#76767B;}.cls-1:hover{fill:#FF3570}</style></defs><rect class="cls-1" width="490.16" height="490.16" rx="84.61" mask="url(#Mask)" /></svg>',
        },
        ariaLabel: 'Mermaid.ai',
        link: 'https://mermaid.ai/',
      },
    ],
  },
});

// Top (across the page) menu
function nav() {
  const hostname = getDocsHostname();
  const archivedNavItems = getArchivedVersionNavItems(packageJson.version, hostname, siteUrl);
  const baseNav = [
    { text: 'Quickstart', link: '/intro/', activeMatch: '/intro/(index.html)?$' },
    {
      text: 'Install & API',
      link: '/config/usage',
      activeMatch: '/config/(?!editors|migration)|/syntax/grid-layout',
    },
    {
      text: 'Syntax',
      link: '/intro/syntax-reference',
      activeMatch:
        '/syntax/(?!grid-layout)|/intro/(syntax-reference|common-label-handling)|/agentflow/',
    },
    {
      text: 'Integrations',
      link: '/ecosystem/integrations-community',
      activeMatch: '/ecosystem/|/config/editors',
    },
    {
      text: 'Contributing',
      activeMatch: '/community/|/adding-new-shape',
      items: [
        { text: 'Contributing Guide', link: '/community/contributing' },
        { text: 'Discord', link: 'https://discord.gg/sKeNQX4Wtj' },
      ],
    },
    {
      text: `v${packageJson.version.replace(/-.*$/, '')}`,
      activeMatch: '/v13/|/news/|/config/migration',
      items: [
        {
          text: 'v12 vs v13',
          link: '/v13/',
        },
        {
          text: 'Migrating from v12 to v13',
          link: '/config/migration',
        },
        {
          text: 'Latest News',
          link: '/news/announcements',
        },
        {
          text: 'Changelog',
          link: 'https://github.com/mermaid-js/mermaid/releases',
        },
        ...(archivedNavItems.length > 0
          ? [
              {
                text: 'Previous versions',
                items: archivedNavItems,
              },
            ]
          : []),
      ],
    },
    {
      text: 'Live Editor',
      link: 'https://mermaid.live/edit',
      target: '_blank',
      rel: 'external',
    },
  ];

  return withConditionalHomeNav(baseNav, hostname);
}

function section(icon: string, title: string) {
  return `<span aria-hidden="true" class="mdi ${icon}"></span>${title}`;
}

function sidebarAll() {
  return [
    {
      text: section('mdi-book-open-page-variant-outline', 'Getting started'),
      collapsed: true,
      items: [
        { text: 'Quickstart', link: '/intro/' },
        { text: 'Syntax Basics', link: '/intro/syntax-reference' },
        { text: 'Common Label Handling', link: '/intro/common-label-handling' },
        {
          text: 'Embedded Diagrams <span class="VPBadge tip">New</span>',
          link: '/syntax/embedded-diagrams',
        },
        { text: 'Examples Gallery', link: '/syntax/all-examples' },
      ],
    },
    ...sidebarSyntax(),
    ...sidebarConfig(),
    ...sidebarEcosystem(),
    ...sidebarAgentflow(),
    ...sidebarContributing(),
    ...sidebarNews(),
  ];
}

function sidebarSyntax() {
  return [
    {
      text: '<span aria-hidden="true" class="mdi mdi-chart-tree" data-diagrams></span>Diagram syntax',
      collapsed: true,
      items: [
        // Top 5 most popular diagrams
        syntaxItem('Flowchart', 'flowchart'),
        syntaxItem('Sequence Diagram', 'sequenceDiagram'),
        syntaxItem('Class Diagram', 'classDiagram'),
        syntaxItem('State Diagram', 'stateDiagram'),
        syntaxItem('Entity Relationship Diagram', 'entityRelationshipDiagram'),
        {
          text: 'More diagrams (A–Z)',
          collapsed: true,
          items: [
            syntaxItem('Agentflow', 'agentflow'),
            syntaxItem('Architecture', 'architecture'),
            syntaxItem('Block Diagram', 'block'),
            syntaxItem('C4 Diagram', 'c4'),
            syntaxItem('Cynefin', 'cynefin'),
            syntaxItem('Event Modeling', 'eventmodeling'),
            syntaxItem('Gantt', 'gantt'),
            syntaxItem('GitGraph (Git) Diagram', 'gitgraph'),
            syntaxItem('Ishikawa', 'ishikawa'),
            syntaxItem('JSON & YAML', 'json'),
            syntaxItem('Kanban', 'kanban'),
            syntaxItem('Mindmaps', 'mindmap'),
            syntaxItem('Packet', 'packet'),
            syntaxItem('Pie Chart', 'pie'),
            syntaxItem('Quadrant Chart', 'quadrantChart'),
            syntaxItem('Radar', 'radar'),
            syntaxItem('Railroad', 'railroad'),
            syntaxItem('Requirement Diagram', 'requirementDiagram'),
            syntaxItem('Sankey', 'sankey'),
            syntaxItem('Swimlanes Diagram', 'swimlanes'),
            syntaxItem('Timeline', 'timeline'),
            syntaxItem('Treemap', 'treemap'),
            syntaxItem('TreeView', 'treeView'),
            syntaxItem('Use Case Diagram', 'usecase'),
            syntaxItem('User Journey', 'userJourney'),
            syntaxItem('Venn', 'venn'),
            syntaxItem('Wardley', 'wardley'),
            syntaxItem('XY Chart', 'xyChart'),
            syntaxItem('ZenUML', 'zenuml'),
          ],
        },
      ],
    },
  ];
}

function sidebarAgentflow() {
  return [
    {
      text: section('mdi-robot-outline', 'Agentflow'),
      collapsed: true,
      items: [
        { text: 'Overview', link: '/agentflow/' },
        {
          text: 'Learn',
          collapsed: true,
          items: [
            { text: 'Your first agent', link: '/agentflow/learn/your-first-agent' },
            { text: 'Steps in a flow', link: '/agentflow/learn/steps-in-a-flow' },
            {
              text: 'Branching with decisions',
              link: '/agentflow/learn/branching-with-decisions',
            },
            { text: 'Loops', link: '/agentflow/learn/loops' },
            { text: 'Using connectors', link: '/agentflow/learn/using-connectors' },
            { text: 'Starting a flow', link: '/agentflow/learn/starting-a-flow' },
            { text: 'Cheat sheet', link: '/agentflow/learn/cheat-sheet' },
          ],
        },
        {
          text: 'Shapes',
          collapsed: true,
          items: [
            { text: 'Overview', link: '/agentflow/shapes/' },
            { text: 'Flow', link: '/agentflow/shapes/flow' },
            { text: 'Task', link: '/agentflow/shapes/task' },
            { text: 'Decision', link: '/agentflow/shapes/decision' },
            { text: 'Input', link: '/agentflow/shapes/input' },
            { text: 'Connector', link: '/agentflow/shapes/connector' },
            { text: 'Arrow', link: '/agentflow/shapes/arrow' },
            { text: 'Dotted link', link: '/agentflow/shapes/dotted-link' },
          ],
        },
        { text: 'Triggers', link: '/agentflow/triggers' },
        { text: 'Diagnostics', link: '/agentflow/diagnostics' },
      ],
    },
  ];
}

function syntaxItem(text: string, page: string) {
  return {
    text: betaSyntaxPages.has(page) ? `${text} <span class="VPBadge warning">Beta</span>` : text,
    link: `/syntax/${page}`,
  };
}

function sidebarConfig() {
  return [
    {
      text: section('mdi-code-tags', 'Install & API'),
      collapsed: true,
      items: [
        { text: 'Install & API', link: '/config/usage' },
        { text: 'CLI', link: '/config/mermaidCLI' },
        { text: 'Packages & Bundles', link: '/config/packages' },
        { text: 'Web Workers & Timeouts', link: '/config/web-worker' },
      ],
    },
    {
      text: section('mdi-tune-variant', 'Customization'),
      collapsed: true,
      items: [
        { text: 'Plugins & Layouts', link: '/config/plugins' },
        { text: 'Grid Layout', link: '/syntax/grid-layout' },
        { text: 'TeX Math', link: '/config/math' },
        { text: 'Configuration', link: '/config/configuration' },
        { text: 'Configuration Reference', link: '/config/schema-docs/config' },
        { text: 'Themes', link: '/config/theming' },
        { text: 'Fonts', link: '/config/fonts' },
      ],
    },
  ];
}

function sidebarEcosystem() {
  return [
    {
      text: section('mdi-puzzle-outline', 'Integrations'),
      collapsed: true,
      items: [
        { text: 'Editor Tooling', link: '/config/editors' },
        { text: 'Community Integrations', link: '/ecosystem/integrations-community' },
        { text: 'Mermaid Chart', link: '/ecosystem/mermaid-chart' },
      ],
    },
  ];
}

function sidebarContributing() {
  return [
    {
      text: section('mdi-account-group-outline', 'Contributing'),
      collapsed: true,
      items: [
        { text: 'Contributing Guide', link: '/community/contributing' },
        { text: 'Repository Layout', link: '/community/repo-layout' },
        { text: 'Architecture', link: '/community/architecture' },
        { text: 'Testing', link: '/community/testing' },
        { text: 'Adding Diagrams', link: '/community/new-diagram' },
        { text: 'Writing a Parser', link: '/community/new-diagram-parser' },
        { text: 'Adding Layouts', link: '/community/layout-makers-guide' },
        { text: 'Adding Shapes', link: '/adding-new-shape' },
        { text: "Plugin Maker's Guide", link: '/community/plugin-makers-guide' },
        { text: 'Security', link: '/community/security' },
      ],
    },
  ];
}

function sidebarNews() {
  const archivedSidebarItems = getArchivedVersionSidebarItems(
    packageJson.version,
    getDocsHostname(),
    siteUrl
  );
  return [
    {
      text: section('mdi-tag-outline', 'Releases'),
      collapsed: true,
      items: [
        { text: 'v12 vs v13', link: '/v13/' },
        { text: 'Migrating from v12', link: '/config/migration' },
        { text: 'Announcements', link: '/news/announcements' },
        { text: 'Blog', link: '/news/blog' },
        ...archivedSidebarItems,
      ],
    },
  ];
}

/**
 * Return a string that puts together the pagePage, a '#', then the given id
 * @returns  the fully formed path
 */
function pathToId(pagePath: string, id = ''): string {
  return pagePath + '#' + id;
}
