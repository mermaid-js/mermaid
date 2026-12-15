import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import matter from 'gray-matter';
import { getPageDescription } from './pageMetadata.js';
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

const getFrontmatterDescription = (source: string): string | undefined => {
  const { data } = matter(source);
  return typeof data.description === 'string' ? data.description.trim() || undefined : undefined;
};

/**
 * Turns a docs page source into markdown an LLM can read without the docs site's build.
 * `embeds` gives the markdown that stands in for a component the page mounts, by its tag name:
 * a line holding only `<ConfigReference />` becomes `embeds.ConfigReference`.
 */
export const toLlmsMarkdown = (source: string, embeds: Record<string, string> = {}): string =>
  expandVirtualIncludes(matter(source).content)
    .replace(/^<([A-Z]\w*)\s*\/>$/gm, (tag, name: string) =>
      Object.hasOwn(embeds, name) ? embeds[name] : tag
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
  const sections = getLlmsSections(sidebar);
  const embeds = {
    ExamplesGallery: buildDiagramExamplesDoc(),
    ConfigReference: configReferenceMarkdown(readFileSync(join(srcDir, CONFIG_REFERENCE), 'utf8')),
  };
  const pages = new Map<string, LlmsPage>();
  for (const link of sections.flatMap((section) => section.links)) {
    const sourcePath = join(srcDir, link.relativePath);
    if (!existsSync(sourcePath)) {
      throw new Error(`llms.txt: sidebar link to missing page ${link.relativePath}`);
    }
    const source = readFileSync(sourcePath, 'utf8');
    const markdown = toLlmsMarkdown(source, embeds);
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
