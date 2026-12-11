/**
 * Lazy loader entry for `@mermaid-js/plugin-hand-drawn` (DESIGN §12.2, D911).
 *
 * Registers the `hand-drawn` config fragment eagerly without importing `roughjs`, and dynamically
 * imports the plugin body on the first render with `handDrawn: true` (or `look: handDrawn`).
 */
import type { LazyExtension } from '@mermaid-js/core';
import { configFragment } from './generated/config-fragment.ts';

/** Lazy descriptor for `registerExternalDiagrams([handDrawnLoader])`. */
export const handDrawnLoader: LazyExtension = {
  id: 'hand-drawn',
  config: configFragment,
  needs(_parse, request) {
    return (request.config as { handDrawn?: unknown }).handDrawn === true;
  },
  load: () => import('./index.ts'),
};

export default handDrawnLoader;
