/**
 * Prepares the built docs of an older major version for `/v<major>/` on mermaid.js.org.
 *
 *   node .vitepress/scripts/prepareLegacyDocs.ts <dist> <major> [latestPath]
 *
 * Every page gets a banner that links to the latest docs and is kept out of search engines, and
 * root-relative paths the older build hard-codes, in its pages, its JavaScript and its header
 * logo, are pointed at its own copies.
 * The older build's sitemap and robots.txt are removed: only the latest docs' copies at the
 * site root count. It runs in the publish workflow without installing anything, so it uses
 * Node built-ins and only the TypeScript syntax Node can strip.
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const BANNER_HEIGHT = '40px';

const style = `<style id="legacy-docs-banner-style">
:root { --vp-layout-top-height: ${BANNER_HEIGHT}; }
#legacy-docs-banner { position: fixed; inset: 0 0 auto; z-index: 100; height: ${BANNER_HEIGHT}; display: flex; align-items: center; justify-content: center; gap: 0.5em; padding: 0 16px; background: #fff3cd; color: #664d03; font: 14px/1.3 var(--vp-font-family-base, sans-serif); text-align: center; }
#legacy-docs-banner a { color: inherit; font-weight: 600; text-decoration: underline; }
.dark #legacy-docs-banner { background: #332701; color: #ffda6a; }
</style>`;

export const legacyBanner = (major: number, latestPath: string): string =>
  `<div id="legacy-docs-banner" role="note">You are reading the documentation for Mermaid v${major}.` +
  ` <a href="${latestPath}" target="_self">Read the latest docs</a></div>`;

/**
 * Points root-relative `src` and `href` attributes that the older build hard-codes, such as
 * `/favicon.ico` or contributor avatars, at that build's own copy under `base` when it has one.
 */
export const rebaseRootLinks = (
  html: string,
  base: string,
  hasFile: (path: string) => boolean
): string =>
  html.replace(/(\s(?:src|href))="\/(?!\/)([^"#?]+)([^"]*)"/g, (match, attr, path, rest) =>
    !`/${path}`.startsWith(base) && hasFile(path) ? `${attr}="${base}${path}${rest}"` : match
  );

/**
 * Points the header logo at the older version's home. v11 and v12 set `logoLink: '/'`, which
 * VitePress uses as is, both in the rendered link and in the site data the client hydrates from.
 */
export const rebaseLogoLink = (html: string, base: string): string =>
  html
    .replace(/(<a class="title"[^>]*\shref=")\/"/, `$1${base}"`)
    .replace(/(logoLink\\?":\\?")\/(\\?")/, `$1${base}$2`);

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Points quoted root paths into `folders` at the older build's own copies, in JavaScript. */
export const rebaseAssetFolders = (js: string, base: string, folders: string[]): string =>
  folders.length === 0
    ? js
    : js.replace(new RegExp(`(["'\`])/(${folders.map(escapeRegExp).join('|')})/`, 'g'), `$1${base}$2/`);

/**
 * Adds the noindex tag and the banner to one page. `target` keeps VitePress's router from
 * treating the link as a page of the older build. Pages that already have the banner are
 * returned unchanged, so running the script twice is harmless.
 */
export const addLegacyBanner = (html: string, major: number, latestPath = '/'): string => {
  if (html.includes('id="legacy-docs-banner"')) {
    return html;
  }
  const robots = /<meta name="robots"[^>]*>/.test(html)
    ? ''
    : '<meta name="robots" content="noindex">';
  return html
    .replace(/<link rel="canonical"[^>]*>/g, '')
    .replace('</head>', `${robots}${style}</head>`)
    .replace(/<body([^>]*)>/, `<body$1>${legacyBanner(major, latestPath)}`);
};

const filesEndingWith = (dir: string, extension: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return filesEndingWith(path, extension);
    }
    return entry.name.endsWith(extension) ? [path] : [];
  });

/**
 * Top-level folders of the build that hold files but no pages, such as `user-avatars`. Older
 * themes build paths into them in JavaScript without the base, while links to pages get it from
 * VitePress. Vite already prefixes `assets`.
 */
const assetFolders = (dist: string): string[] =>
  readdirSync(dist, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'assets')
    .map((entry) => entry.name)
    .filter((name) => filesEndingWith(join(dist, name), '.html').length === 0);

export const prepareLegacyDocs = (dist: string, major: number, latestPath = '/'): number => {
  for (const name of ['sitemap.xml', 'robots.txt']) {
    rmSync(join(dist, name), { force: true });
  }
  const base = `${latestPath.replace(/\/?$/, '/')}v${major}/`;
  const hasFile = (path: string) => existsSync(join(dist, path));
  const folders = assetFolders(dist);
  for (const file of filesEndingWith(join(dist, 'assets'), '.js')) {
    writeFileSync(file, rebaseAssetFolders(readFileSync(file, 'utf8'), base, folders));
  }
  const pages = filesEndingWith(dist, '.html');
  for (const file of pages) {
    const html = rebaseLogoLink(rebaseRootLinks(readFileSync(file, 'utf8'), base, hasFile), base);
    writeFileSync(file, addLegacyBanner(html, major, latestPath));
  }
  return pages.length;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dist, majorArg, latestPath = '/'] = process.argv.slice(2);
  const major = Number(majorArg);
  if (!dist || !Number.isInteger(major)) {
    throw new Error('Usage: prepareLegacyDocs.ts <dist> <major> [latestPath]');
  }
  const count = prepareLegacyDocs(dist, major, latestPath);
  process.stdout.write(`Added the v${major} banner to ${count} pages in ${dist}\n`);
}
