/**
 * Re-exports the CDN base helpers from `@mermaid-js/mermaid-base/internal` so `scripts/cdn-build.ts`
 * and `cdn.spec.ts` keep a single module path per build copy.
 */
export { cdnUrl, setCdnBase, setDefaultBase, withCdnBase } from '@mermaid-js/mermaid-base/internal';
