import { isMermaidJsOrgHostname } from './headerDomainRules.js';

/**
 * Build-time override of the homepage hero copy based on DOCS_HOSTNAME.
 *
 * Note: index.md frontmatter is static, so this is applied via VitePress transformPageData.
 */
export function applyHomePageHeroCopy(pageData: any, hostname: string): void {
  if (!pageData || pageData.relativePath !== 'index.md') {
    return;
  }

  if (isMermaidJsOrgHostname(hostname)) {
    return;
  }

  if (!pageData.frontmatter?.showcase) return;

  const hero = pageData.frontmatter.showcase as Record<string, unknown>;
  hero.text = 'Starts Here';
  hero.tagline =
    'The home of Mermaid — the open-source diagramming library and the collaborative platform built on top of it. Docs, live editor, integrations, and team features — all in one place.';
}
