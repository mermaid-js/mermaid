/**
 * Checks on this workspace that the release rehearsal would otherwise catch only after a build,
 * a pack and a local registry: run in `pnpm test`, so a new package or facet can't break it.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { firstPartyFacets } from '../../../packages/language-service/src/generated/facets.gen.ts';
import { FACET_PEERS } from './adapters-check.ts';
import { withDependents } from './preflight.ts';
import { publishedPackages } from './publish.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const published = publishedPackages(ROOT);

const readRawManifest = (dir: string) =>
  JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
    name: string;
    main?: string;
    types?: string;
    files?: string[];
    engines?: { node?: string };
    exports?: Record<string, unknown>;
  };

describe('published packages in this workspace', () => {
  it.each(published.map((p) => [p.manifest.name, p.dir] as const))(
    '%s has a README.md for its npm page',
    (_name, dir) => {
      expect(existsSync(join(dir, 'README.md'))).toBe(true);
    }
  );

  it.each(published.map((p) => [p.manifest.name, p.dir] as const))(
    '%s exposes ./package.json, and top-level main/types when it has a root entry',
    (_name, dir) => {
      const pkg = readRawManifest(dir);
      expect(pkg.exports?.['./package.json']).toBe('./package.json');
      if (pkg.exports?.['.'] !== undefined) {
        expect(pkg.main).toBe('./dist/index.js');
        expect(pkg.types).toBe('./dist/index.d.ts');
      } else {
        expect(pkg.main).toBeUndefined();
        expect(pkg.types).toBeUndefined();
      }
    }
  );

  it('mermaid includes README.md in files and exports its CDN bundle files', () => {
    const mermaid = readRawManifest(join(ROOT, 'packages', 'mermaid'));
    expect(mermaid.files).toContain('README.md');
    expect(mermaid.exports?.['./dist/mermaid.esm.min.mjs']).toBe('./dist/mermaid.esm.min.mjs');
    expect(mermaid.exports?.['./dist/mermaid.min.js']).toBe('./dist/mermaid.min.js');
  });

  it('language-server requires at least the Node version its runtime dependencies require', () => {
    const server = readRawManifest(join(ROOT, 'packages', 'language-server'));
    const autoload = readRawManifest(join(ROOT, 'packages', 'plugin-autoload'));
    expect(server.engines?.node).toBe(autoload.engines?.node);
  });

  it("installs the language service's facet peers by package name, one per loaded facet", () => {
    const names = new Set(published.map((p) => p.manifest.name));
    for (const peer of FACET_PEERS) expect(names, peer).toContain(peer);
    const loaded = new Set(firstPartyFacets.filter((e) => e.load !== undefined).map((e) => e.id));
    expect(FACET_PEERS).toHaveLength(loaded.size);
  });

  it('a flowchart-only changeset re-releases flowchart and its dependents, as the rehearsal expects', () => {
    expect(
      withDependents(
        published.map((p) => p.manifest),
        '@mermaid-js/diagram-flowchart'
      )
    ).toEqual([
      '@mermaid-js/diagram-flowchart',
      '@mermaid-js/language-server',
      '@mermaid-js/language-service',
      '@mermaid-js/language-service-codemirror',
      '@mermaid-js/language-service-monaco',
      'mermaid',
    ]);
  });
});
