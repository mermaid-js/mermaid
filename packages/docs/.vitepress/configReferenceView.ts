import type { ConfigItem, ConfigReferenceData } from './configSchemaLoader.js';

export type CopyFormat = 'yaml' | 'js';

/** What the reference shows when it opens. */
export interface ReferenceView {
  query: string;
  scope: string;
  showDeprecated: boolean;
  /** The id of the card a deep link names. */
  targetId?: string;
}

export function anchorId(path: string): string {
  return path.replace(/[^A-Za-z0-9_-]+/g, '-').toLowerCase();
}

/** A URL may repeat a parameter (`?q=a&q=b`), which arrives as an array: the first one counts. */
const firstText = (value: unknown): string => {
  const first: unknown = Array.isArray(value) ? value[0] : value;
  return typeof first === 'string' ? first.trim() : '';
};

/**
 * The view for the page's URL: `?q=` searches every scope, `?scope=` opens one, and a `#key`
 * hash opens the scope of that key, shown with the deprecated keys when it is one of them.
 */
export function initialView(
  params: { q?: unknown; scope?: unknown },
  hash: string,
  data: Pick<ConfigReferenceData, 'items' | 'scopes'>
): ReferenceView {
  const query = firstText(params.q);
  if (query) return { query, scope: 'all', showDeprecated: false };

  const scope = firstText(params.scope);
  if (scope === 'all' || data.scopes.some((s) => s.id === scope)) {
    return { query: '', scope, showDeprecated: false };
  }

  return hashView(hash, data) ?? { query: '', scope: 'global', showDeprecated: false };
}

/**
 * The view that shows the card a `#key` hash names, or `undefined` when no key has that id.
 * A link to a card can be followed while the page is open, with another scope or a search
 * showing: the card is only in the page once its own scope is.
 */
export function hashView(
  hash: string,
  data: Pick<ConfigReferenceData, 'items'>
): ReferenceView | undefined {
  const targetId = hash.replace(/^#/, '');
  const match = targetId ? data.items.find((item) => anchorId(item.path) === targetId) : undefined;
  return match
    ? { query: '', scope: match.scope, showDeprecated: !match.active, targetId }
    : undefined;
}

/**
 * The text a card copies: front matter, or a call to `initialize()` for the JS format and for
 * a key that diagram text cannot set.
 */
export function buildSnippet(item: ConfigItem, format: CopyFormat): string {
  const parts = item.path.split('.');
  const pad = (depth: number) => '  '.repeat(depth + 1);

  if (format === 'js' || item.integratorOnly) {
    const keys = parts.map((p) => (p.includes('-') ? `'${p}'` : p));
    const open = keys.map(
      (k, i) => `${pad(i)}${k}: ${i === keys.length - 1 ? `${item.sampleValue},` : '{'}`
    );
    const close = keys.slice(0, -1).map((_, i) => `${pad(keys.length - 2 - i)}},`);
    const imports = item.sampleImport ? [item.sampleImport, ''] : [];
    return [...imports, 'mermaid.initialize({', ...open, ...close, '});'].join('\n');
  }

  const lines = parts.map(
    (p, i) => `${pad(i)}${p}:${i === parts.length - 1 ? ` ${item.sampleValue}` : ''}`
  );
  return ['---', 'config:', ...lines, '---'].join('\n');
}
