import MiniSearch from 'minisearch';
import type { ConfigItem } from './configSchemaLoader.js';

/**
 * The search of the configuration reference. Returns the indices of the matching items, so the
 * page keeps the reference's own order.
 */
export function createConfigSearch(items: readonly ConfigItem[]): (query: string) => Set<number> {
  const index = new MiniSearch({
    fields: ['path', 'summary', 'pluginPackage', 'enumText', 'aliasText'],
    searchOptions: { prefix: true, fuzzy: 0.15, combineWith: 'AND' },
    tokenize: (text) =>
      text
        .toLowerCase()
        .split(/[\s.|"'`[\],:/-]+/)
        .filter(Boolean),
  });
  index.addAll(
    items.map((item, id) => ({
      id,
      path: item.path,
      summary: item.summary,
      pluginPackage: item.pluginPackage ?? '',
      enumText: item.enumValues?.join(' ') ?? '',
      aliasText: item.legacyAliases?.join(' ') ?? '',
    }))
  );
  return (query) => new Set(index.search(query).map((result) => Number(result.id)));
}
