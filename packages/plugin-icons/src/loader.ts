/**
 * Lazy loader entry for `@mermaid-js/plugin-icons` (DESIGN §12.2, D910).
 *
 * Claims `icons` eagerly (silencing `ICON_PACKS_UNSUPPORTED`) without importing the icon
 * converter or resolver, and dynamically imports the plugin body on the first SVG render that
 * names an icon in a label (`fa:fa-…`) or shape (`DiagramPlugin.icons`).
 */
import { someString, type LazyExtension, type ResourceRequest } from '@mermaid-js/core';
import type { ParseOutput } from '@mermaid-js/core/parser-kit';

// D296: same label icon pattern as `index.ts` and core's `ICON_NOT_RENDERED` feature.
// cspell:disable-next-line
const LABEL = /(fa[bdklrs]?):fa-([\w-]+)/;

/** Pure memoisation per parse object so `prepare()` and `renderSync()` walk a parse once. */
const needsByParse = new WeakMap<object, boolean>();

function hasIcon(parse: ParseOutput<unknown>, request: ResourceRequest): boolean {
  let found = needsByParse.get(parse);
  if (found === undefined) {
    found =
      (request.icons?.().length ?? 0) > 0 ||
      (request.labels
        ? request.labels().some((text) => LABEL.test(text))
        : someString(parse.model, (text) => LABEL.test(text)));
    needsByParse.set(parse, found);
  }
  return found;
}

/** Lazy descriptor for `registerExternalDiagrams([iconsLoader])`. */
export const iconsLoader: LazyExtension = {
  id: 'icons',
  claims: ['icons'],
  needs(parse, request) {
    return request.format === 'svg' && hasIcon(parse, request);
  },
  load: () => import('./index.ts'),
};

export default iconsLoader;
