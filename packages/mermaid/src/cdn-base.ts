/**
 * Re-exports `cdnUrl` from `@mermaid-js/mermaid-base/internal` so `scripts/cdn-build.ts` and
 * `cdn.spec.ts` keep a single module path per build copy.
 */
export { cdnUrl } from '@mermaid-js/mermaid-base/internal';
