/**
 * Text for the site search on pages whose content is rendered by a Vue component. The search
 * index is built from each page's Markdown, so without this the config reference and the
 * examples gallery are found by their intro only (#9309).
 *
 * Each entry is a heading with the id that the component gives its card, so a search result
 * opens the card or the example.
 */
import { diagramData } from '../../examples/src/index.ts';
import { buildGallery } from './components/exampleGallery.js';
import { anchorId } from './configReferenceView.js';
import { loadConfigReferenceData } from './configSchemaLoader.js';

const section = (heading: string, id: string, ...body: string[]): string =>
  [`## ${heading} {#${id}}`, ...body].join('\n\n');

const configReferenceContent = (): string =>
  loadConfigReferenceData()
    .items.map((item) =>
      section(
        `\`${item.path}\``,
        anchorId(item.path),
        [item.summary, item.details, ...(item.legacyAliases ?? [])].filter(Boolean).join(' ')
      )
    )
    .join('\n\n');

/** The longest fence in `code`, so the fence around it is longer. */
const fenceFor = (code: string): string =>
  '`'.repeat(Math.max(3, ...[...code.matchAll(/`{3,}/g)].map(([run]) => run.length + 1)));

const galleryContent = (): string =>
  buildGallery(diagramData)
    .map(({ id, title, group, code }) => {
      const fence = fenceFor(code);
      // `txt`, not `mermaid`: the index needs the source as text, not a rendered diagram.
      return section(title, id, group, `${fence}txt\n${code}\n${fence}`);
    })
    .join('\n\n');

const CONTENT: Readonly<Record<string, () => string>> = {
  'config/schema-docs/config.md': configReferenceContent,
  'syntax/all-examples.md': galleryContent,
};

/** The Markdown the search indexes for the page `relativePath`. */
export const withSearchContent = (source: string, relativePath: string | undefined): string => {
  const content = relativePath === undefined ? undefined : CONTENT[relativePath];
  return content ? `${source}\n${content()}\n` : source;
};
