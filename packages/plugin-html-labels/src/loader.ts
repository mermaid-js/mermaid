/**
 * Lazy loader entry for `@mermaid-js/plugin-html-labels` (DESIGN §12.2, D911).
 *
 * Registers the `html-labels` config fragment eagerly without importing DOMPurify or the DOM
 * measurer, and dynamically imports the plugin body on the first non-deterministic SVG render
 * where `html.labels` is enabled.
 */
import type { LazyExtension } from '@mermaid-js/core';
import type { ConfigFragment } from '@mermaid-js/core/config';
import { configFragment } from './generated/config-fragment.ts';

/** Options for {@link createHtmlLabelsLoader}. */
export interface HtmlLabelsLoaderOptions {
  /**
   * Default value of `html.labels` (default: `true`). Pass `false` to keep labels as SVG text
   * until the integrator calls `initialize({ htmlLabels: true })` (D911).
   */
  readonly defaultEnabled?: boolean;
  /**
   * Lists `html` in `secure` so diagram front matter and directives cannot turn HTML labels on
   * or off (D911).
   */
  readonly secure?: boolean;
}

function fragmentFor(options?: HtmlLabelsLoaderOptions): ConfigFragment {
  const defaultOff = options?.defaultEnabled === false;
  const secure = options?.secure === true;
  if (!defaultOff && !secure) return configFragment;
  return {
    ...configFragment,
    ...(defaultOff ? { defaults: { html: { labels: false } } } : {}),
    ...(secure ? { secure: ['html'] } : {}),
  };
}

/** Creates a lazy descriptor for `registerExternalDiagrams([createHtmlLabelsLoader(options)])`. */
export function createHtmlLabelsLoader(
  options?: HtmlLabelsLoaderOptions
): LazyExtension<Element, unknown> {
  return {
    id: 'html-labels',
    claims: ['html-labels'],
    config: fragmentFor(options),
    needs(_parse, request) {
      if (request.format !== 'svg' || request.deterministic === true) return false;
      const html = (request.config as { html?: { labels?: unknown } }).html;
      return html?.labels !== false;
    },
    load: () => import('./index.ts'),
  };
}

/** Default lazy descriptor (`html.labels: true`) for `registerExternalDiagrams([htmlLabelsLoader])`. */
export const htmlLabelsLoader: LazyExtension<Element, unknown> = createHtmlLabelsLoader();

export default htmlLabelsLoader;
