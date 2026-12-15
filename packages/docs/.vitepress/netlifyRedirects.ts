import { removedPageTrees, removedSchemaDocPages, urlRedirectMap } from './theme/redirect.js';

/**
 * The redirects of `theme/redirect.ts` as a Netlify `_redirects` file, so that a removed page
 * answers with HTTP 301 and a `Location` header. The redirect in the theme needs JavaScript:
 * a crawler, `curl` or a link checker only sees the 404 (#9309).
 *
 * Every rule is forced (`!`): the 404 page must not answer in its place. The old docs ids
 * (`/#/flowchart`) are not here: a host never sees the fragment of a URL.
 *
 * @param base - The site's base path, e.g. `/docs/`.
 */
export const netlifyRedirects = (base: string): string => {
  const rule = (from: string, target: string) => `${base}${from.slice(1)} ${base}${target} 301!`;
  const schemaDocs = 'config/schema-docs/config.html';
  return [
    ...Object.entries(urlRedirectMap).map(([from, target]) => rule(from, target)),
    ...Object.entries(removedPageTrees).map(([tree, target]) => rule(`${tree}*`, target)),
    ...removedSchemaDocPages.flatMap((page) => [
      rule(`/config/schema-docs/${page}`, schemaDocs),
      rule(`/config/schema-docs/${page}.html`, schemaDocs),
    ]),
    '',
  ].join('\n');
};
