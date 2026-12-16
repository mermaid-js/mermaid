import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import { loadDiagramOptions } from './diagramOptionsLoader.js';
import { installChoicesMarkdown, v13DemoMarkdown } from './llmsEmbeds.js';
import { loadPackagePeers } from './packagePeersLoader.js';
import { getPageDescription } from './pageMetadata.js';
import { repoLinkToGitHub } from './repoLinks.js';
import { buildDiagramExamplesDoc, expandVirtualIncludes } from './virtualIncludes.js';

export interface SidebarItem {
  text?: string;
  link?: string;
  items?: SidebarItem[];
}

export interface LlmsLink {
  title: string;
  /** Path of the page's source, relative to the docs root, e.g. `syntax/flowchart.md`. */
  relativePath: string;
}

export interface LlmsSection {
  title: string;
  links: LlmsLink[];
}

export interface LlmsPage extends LlmsLink {
  description?: string;
  /** The page as plain markdown, ready to serve to an LLM. */
  markdown: string;
}

const header = (siteUrl: string) => `# Mermaid

> Mermaid.js is a free, MIT-licensed, open-source JavaScript library that renders Markdown-style text definitions into flowcharts, sequence diagrams, ER diagrams, Gantt charts and many other diagram types, as SVG or ASCII, in browsers, Node.js and terminals. It was created by Knut Sveidqvist. This site, ${siteUrl}, is its official documentation.

"Mermaid" refers to two related things. Mermaid.js is the open-source library documented here; its source code is at https://github.com/mermaid-js/mermaid. Mermaid at https://mermaid.ai/ is a commercial product from Mermaid Chart Inc., the company Knut Sveidqvist founded, built on top of the library. It adds a visual editor, Mermaid AI, real-time collaboration and team features. The core Mermaid syntax is free and open source, and no paid plan is required to use it.

Each link below points to the page as plain markdown. The whole documentation as a single file is at ${siteUrl}llms-full.txt.`;

const footer = `## Open source

- [mermaid-js/mermaid on GitHub](https://github.com/mermaid-js/mermaid): Source code, issues and releases of the MIT-licensed Mermaid.js library.
- [mermaid-js/mermaid-live-editor on GitHub](https://github.com/mermaid-js/mermaid-live-editor): Source code of the open-source Mermaid Live Editor, also hosted at https://mermaid.live/edit.
- [Live Editor](https://mermaid.live/edit): Free browser editor to write and preview Mermaid diagrams without signing up.
- [What mermaid.ai means for the open-source project](https://mermaid.ai/blog/posts/mermaid-has-a-new-home-heres-what-that-means-for-the-open-source-project): The library stays free and open source; the GitHub repository, license and contribution process are unchanged.

## Optional

- [Mermaid (mermaid.ai)](https://mermaid.ai/): Commercial diagramming platform built on Mermaid.js, with a visual editor, AI and real-time collaboration.
- [Diagram templates](https://mermaid.ai/community/templates): Ready-made flowchart, sequence, ER, architecture, C4, Gantt, mind map and other diagram templates.`;

export const stripHtml = (text: string): string =>
  text
    .replace(/<span[^>]*\bVPBadge\b[^>]*>[^<]*<\/span>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** The source file of a sidebar link: `/intro/` → `intro/index.md`, `/syntax/pie` → `syntax/pie.md`. */
export const linkToRelativePath = (link: string): string => {
  const path = link.replace(/^\//, '').replace(/[#?].*$/, '');
  if (path === '' || path.endsWith('/')) {
    return `${path}index.md`;
  }
  return `${path.replace(/\.(html|md)$/, '')}.md`;
};

/** Top-level sidebar groups become sections; nested groups are flattened into their section. */
export const getLlmsSections = (sidebar: SidebarItem[]): LlmsSection[] => {
  const seen = new Set<string>();
  const collect = (items: SidebarItem[] = []): LlmsLink[] =>
    items.flatMap((item) => {
      const links: LlmsLink[] = [];
      if (item.link && !/^https?:/.test(item.link)) {
        const relativePath = linkToRelativePath(item.link);
        if (!seen.has(relativePath)) {
          seen.add(relativePath);
          links.push({ title: stripHtml(item.text ?? ''), relativePath });
        }
      }
      return [...links, ...collect(item.items)];
    });

  return sidebar
    .map((group) => ({ title: stripHtml(group.text ?? ''), links: collect([group]) }))
    .filter((section) => section.links.length > 0);
};

/** A line that holds one self-closing Vue component and nothing else. */
const COMPONENT_LINE = /^<([A-Z]\w*)(?:\s[^>]*)?\/>$/gm;

const FENCE = /^\s*(`{3,}|~{3,})\s*(\S*)/;
/** Fences that the docs use for callouts. What they hold is prose, not code. */
const CALLOUTS = new Set(['note', 'tip', 'warning', 'danger', 'info']);

/** Applies `change` to the lines of `markdown` that are not inside a fenced code block. */
const mapOutsideFences = (markdown: string, change: (line: string) => string): string => {
  let open: { marker: string; code: boolean } | undefined;
  return markdown
    .split('\n')
    .map((line) => {
      const [, marker, language = ''] = FENCE.exec(line) ?? [];
      if (marker === undefined) {
        return open?.code ? line : change(line);
      }
      if (open === undefined) {
        open = { marker, code: !CALLOUTS.has(language) };
      } else if (language === '' && marker.startsWith(open.marker)) {
        // A fence with a language opens a block: inside another one it is part of the code.
        open = undefined;
      }
      return line;
    })
    .join('\n');
};

/**
 * The component tags left in a page's markdown. A reader of the markdown copy gets nothing from
 * them, so the build fails on any (see `writeLlmsFiles`).
 */
export const findComponentLines = (markdown: string): string[] => {
  const found: string[] = [];
  mapOutsideFences(markdown, (line) => {
    if (line.search(COMPONENT_LINE) === 0) {
      found.push(line);
    }
    return line;
  });
  return found;
};

export interface LlmsLinkOptions {
  siteUrl: string;
  /** The pages that get a markdown copy, as paths relative to the docs root. */
  exported: ReadonlySet<string>;
  repoRoot: string;
}

/**
 * Where a link of the page `relativePath` goes for a reader who is not on the docs site. In
 * `llms-full.txt` every page is in one file, so a relative link has nothing to be relative to
 * (#9309). A repository file goes to GitHub, as on the built site. A docs page goes to its
 * markdown copy when it has one, and to its HTML page otherwise.
 */
const resolveHref = (href: string, relativePath: string, options: LlmsLinkOptions): string => {
  if (/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(href)) {
    return href;
  }
  const onGitHub = repoLinkToGitHub(href, relativePath, options.repoRoot);
  if (onGitHub) {
    return onGitHub;
  }
  const [, path = '', suffix = ''] = /^([^#?]*)(.*)$/.exec(href) ?? [];
  if (path === '/') {
    return `${options.siteUrl}${suffix}`;
  }
  // A query or a fragment alone is on the page itself.
  const resolved = path.startsWith('/')
    ? path.slice(1)
    : path === ''
      ? relativePath
      : posix.normalize(posix.join(posix.dirname(relativePath), path));
  if (resolved.startsWith('..')) {
    return href;
  }
  const file = resolved === '.' ? 'index' : resolved.endsWith('/') ? `${resolved}index` : resolved;
  const extension = posix.extname(file);
  if (extension !== '' && extension !== '.md' && extension !== '.html') {
    return `${options.siteUrl}${file}${suffix}`;
  }
  const page = `${extension === '' ? file : file.slice(0, -extension.length)}.md`;
  const target = options.exported.has(page) ? page : page.replace(/\.md$/, '.html');
  return `${options.siteUrl}${target}${suffix}`;
};

/** Resolves the links, images and link definitions of a page's markdown. Code is left alone. */
export const resolveLlmsLinks = (
  markdown: string,
  relativePath: string,
  options: LlmsLinkOptions
): string => {
  const resolve = (href: string) => resolveHref(href, relativePath, options);
  const resolveText = (text: string) =>
    text
      .replace(/(\]\()([^)\s]+)/g, (_, open: string, href: string) => open + resolve(href))
      .replace(/^(\[[^\]]+\]:\s*)(\S+)/, (_, label: string, href: string) => label + resolve(href));
  return mapOutsideFences(markdown, (line) =>
    line
      .split(/(`[^`]*`)/)
      .map((part, index) => (index % 2 === 1 ? part : resolveText(part)))
      .join('')
  );
};

const getFrontmatterDescription = (source: string): string | undefined => {
  const { data } = matter(source);
  return typeof data.description === 'string' ? data.description.trim() || undefined : undefined;
};

/**
 * Turns a docs page source into markdown an LLM can read without the docs site's build.
 * `embeds` gives the markdown that stands in for a component the page mounts, by its tag name:
 * a line holding only `<ConfigReference />` becomes `embeds.ConfigReference`. The tag may have
 * attributes.
 */
export const toLlmsMarkdown = (source: string, embeds: Record<string, string> = {}): string =>
  mapOutsideFences(expandVirtualIncludes(matter(source).content), (line) =>
    // A tag inside a code fence is an example of the tag, not the component.
    line.replace(COMPONENT_LINE, (tag, name: string) => embeds[name] ?? tag)
  )
    .replace(/^(`{3,}|~{3,})mermaid-(?:example|collapsed)\b/gm, '$1mermaid')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** Where the generated config reference is, from the docs source folder (`pnpm gen:config`). */
const CONFIG_REFERENCE = '../../v13/docs/config-reference.md';

/**
 * The generated config reference as the body of the Configuration Reference page: every config
 * key with its type, default, v13 status, notes and description. The page itself mounts an
 * interactive component, which a markdown reader cannot use. The title and the generator's
 * comment are dropped, and so is the section of the unpublished `@mermaid-js/layout-tala`.
 */
export const configReferenceMarkdown = (reference: string): string =>
  reference
    .replace(/^# .*\n/, '')
    .replace(/<!-- Generated by [^>]*-->\n/, '')
    .split(/^(?=## )/m)
    .filter((section) => !section.startsWith('## `tala`'))
    .join('')
    .trim();

export const getPageMdUrl = (relativePath: string, siteUrl: string): string =>
  siteUrl + relativePath;

export const buildLlmsTxt = (
  sections: LlmsSection[],
  pages: Map<string, LlmsPage>,
  siteUrl: string
): string => {
  const body = sections.map(({ title, links }) => {
    const lines = links.flatMap(({ relativePath }) => {
      const page = pages.get(relativePath);
      if (!page) {
        return [];
      }
      const description = page.description ? `: ${page.description}` : '';
      return [`- [${page.title}](${getPageMdUrl(relativePath, siteUrl)})${description}`];
    });
    return `## ${title}\n\n${lines.join('\n')}`;
  });
  return `${[header(siteUrl), ...body, footer].join('\n\n')}\n`;
};

export const buildLlmsFullTxt = (pages: LlmsPage[], siteUrl: string): string =>
  `${[
    header(siteUrl).split('\n\nEach link below')[0],
    ...pages.map(
      ({ relativePath, markdown }) =>
        `<!-- Source: ${getPageMdUrl(relativePath, siteUrl)} -->\n\n${markdown}`
    ),
  ].join('\n\n---\n\n')}\n`;

const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url));

/**
 * Pages that are not in the sidebar but belong in the export, each listed after the sidebar
 * page that links to it: the second tab of the v12 to v13 demo is a page of its own.
 */
const UNLISTED_PAGES: Readonly<Record<string, LlmsLink>> = {
  'v13/index.md': { title: 'v13 for diagram authors', relativePath: 'v13/authors.md' },
};

const withUnlistedPages = (sections: LlmsSection[]): LlmsSection[] =>
  sections.map((section) => ({
    ...section,
    links: section.links.flatMap((link) => {
      const unlisted = UNLISTED_PAGES[link.relativePath];
      return unlisted ? [link, unlisted] : [link];
    }),
  }));

/**
 * Stand-ins that are read from the page as VitePress built it, for a component whose text is
 * in its template. Only pages that mount such a component read their HTML.
 */
const builtPageEmbeds = (
  source: string,
  relativePath: string,
  outDir: string,
  siteUrl: string
): Record<string, string> => {
  if (!findComponentLines(source).some((line) => line.startsWith('<V13Demo'))) {
    return {};
  }
  const html = readFileSync(join(outDir, relativePath.replace(/\.md$/, '.html')), 'utf8');
  return { V13Demo: v13DemoMarkdown(html, new URL(siteUrl).origin) };
};

/**
 * VitePress buildEnd hook: writes `llms.txt` (an index of the sidebar pages), `llms-full.txt`
 * (all of them in one file) and a plain markdown copy of each page next to its HTML.
 */
export const writeLlmsFiles = (
  sidebar: SidebarItem[],
  srcDir: string,
  outDir: string,
  siteUrl: string
): void => {
  const sections = withUnlistedPages(getLlmsSections(sidebar));
  const links = sections.flatMap((section) => section.links);
  const embeds = {
    ExamplesGallery: buildDiagramExamplesDoc(),
    ConfigReference: configReferenceMarkdown(readFileSync(join(srcDir, CONFIG_REFERENCE), 'utf8')),
    PluginPicker: installChoicesMarkdown(loadDiagramOptions(), loadPackagePeers()),
  };
  const linkOptions: LlmsLinkOptions = {
    siteUrl,
    exported: new Set(links.map((link) => link.relativePath)),
    repoRoot: REPO_ROOT,
  };
  const pages = new Map<string, LlmsPage>();
  for (const link of links) {
    const sourcePath = join(srcDir, link.relativePath);
    if (!existsSync(sourcePath)) {
      throw new Error(`llms.txt: sidebar link to missing page ${link.relativePath}`);
    }
    const source = readFileSync(sourcePath, 'utf8');
    const embedded = toLlmsMarkdown(source, {
      ...embeds,
      ...builtPageEmbeds(source, link.relativePath, outDir, siteUrl),
    });
    const components = findComponentLines(embedded);
    if (components.length > 0) {
      throw new Error(
        `llms.txt: ${link.relativePath} would be exported with ${components.join(', ')}, which a markdown reader cannot use. Give the component a text stand-in in writeLlmsFiles.`
      );
    }
    const markdown = resolveLlmsLinks(embedded, link.relativePath, linkOptions);
    pages.set(link.relativePath, {
      ...link,
      description: getFrontmatterDescription(source) ?? getPageDescription(source),
      markdown,
    });
    const outPath = join(outDir, link.relativePath);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, `${markdown}\n`);
  }

  writeFileSync(join(outDir, 'llms.txt'), buildLlmsTxt(sections, pages, siteUrl));
  writeFileSync(join(outDir, 'llms-full.txt'), buildLlmsFullTxt([...pages.values()], siteUrl));
};
