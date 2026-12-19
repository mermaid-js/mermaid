import { describe, expect, it } from 'vitest';
import { loadOracle } from '../oracle.ts';
import { decidedOracle } from '../requirement/corpus.ts';

/** What a live v12 fails with under vitest (`tools/vitest/no-live-v12.ts`). */
const BLOCKED = /mermaid@12 is not loaded under vitest \(D863\).*pnpm capture:v12/s;

/**
 * D863, decision 1 of the #1044 review: the specs read v12's results from the capture in every
 * mode. Under vitest, `mermaid-v12` and `mermaid-parser-v12` resolve, for any importer in
 * `packages/conformance`, to a module that throws on import, so no spec can start v12 however it
 * reaches it: a loader, a helper that calls one, a renamed import, a dynamic import. A run that
 * needs a live v12 is the capture command or a command in `src/cli/`, run by tsx outside vitest.
 */
describe('a live mermaid@12 under vitest', () => {
  it('fails to load through the oracle', async () => {
    await expect(loadOracle()).rejects.toThrow(BLOCKED);
  });

  it('fails to load through a helper that loads it', async () => {
    await expect(decidedOracle()).rejects.toThrow(BLOCKED);
  });

  it('fails to load by a dynamic import, written in any quotes, and by a subpath', async () => {
    await expect(import('mermaid-v12')).rejects.toThrow(BLOCKED);
    await expect(import(`mermaid-v12`)).rejects.toThrow(BLOCKED);
    await expect(import('mermaid-parser-v12')).rejects.toThrow(BLOCKED);
    await expect(import('mermaid-v12/package.json')).rejects.toThrow(BLOCKED);
  });

  it('fails to load by a specifier only known at run time', async () => {
    const name = ['mermaid', 'v12'].join('-');
    await expect(import(/* @vite-ignore */ name)).rejects.toThrow(BLOCKED);
  });
});
