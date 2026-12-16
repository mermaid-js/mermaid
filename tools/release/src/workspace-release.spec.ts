/**
 * Checks on this workspace that the release rehearsal would otherwise catch only after a build,
 * a pack and a local registry: run in `pnpm test`, so a new package or facet can't break it.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { firstPartyFacets } from '../../../packages/language-service/src/generated/facets.gen.ts';
import { FACET_PEERS } from './adapters-check.ts';
import { withDependents } from './dependents.ts';
import { publishedPackages } from './publish.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const published = publishedPackages(ROOT);

const readRawManifest = (dir: string) =>
  JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
    name: string;
    main?: string;
    types?: string;
    typesVersions?: Record<string, Record<string, readonly string[]>>;
    files?: string[];
    engines?: { node?: string };
    exports?: Record<string, unknown>;
  };

function expectedTypesVersions(
  exportsField: Record<string, unknown> | undefined
): Record<string, Record<string, string[]>> | undefined {
  const entries: [string, string[]][] = [];
  for (const [key, value] of Object.entries(exportsField ?? {})) {
    if (key === '.' || !key.startsWith('./') || typeof value !== 'object' || value === null)
      continue;
    const types = (value as Record<string, unknown>).types;
    if (typeof types === 'string') entries.push([key.slice(2), [types]]);
  }
  return entries.length > 0 ? { '*': Object.fromEntries(entries) } : undefined;
}

describe('published packages in this workspace', () => {
  it.each(published.map((p) => [p.manifest.name, p.dir] as const))(
    '%s has a README.md for its npm page',
    (_name, dir) => {
      expect(existsSync(join(dir, 'README.md'))).toBe(true);
    }
  );

  it.each(published.map((p) => [p.manifest.name, p.dir] as const))(
    '%s exposes ./package.json, top-level main/types, and typesVersions for typed subpaths',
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
      expect(pkg.typesVersions).toEqual(expectedTypesVersions(pkg.exports));
    }
  );

  it('resolves root and typed subpath declarations under legacy node10 moduleResolution', () => {
    const coreJson = readFileSync(join(ROOT, 'packages', 'core', 'package.json'), 'utf8');
    const mermaidJson = readFileSync(join(ROOT, 'packages', 'mermaid', 'package.json'), 'utf8');
    const baseJson = readFileSync(join(ROOT, 'packages', 'mermaid-base', 'package.json'), 'utf8');
    const maxJson = readFileSync(join(ROOT, 'packages', 'mermaid-max', 'package.json'), 'utf8');
    const gridJson = readFileSync(join(ROOT, 'packages', 'layout-grid', 'package.json'), 'utf8');
    const sharedJson = readFileSync(join(ROOT, 'packages', 'shared', 'package.json'), 'utf8');
    const files: Record<string, string> = {
      '/app/node_modules/@mermaid-js/core/package.json': coreJson,
      '/app/node_modules/@mermaid-js/core/dist/index.d.ts': 'export {};',
      '/app/node_modules/@mermaid-js/core/dist/config/index.d.ts': 'export {};',
      '/app/node_modules/@mermaid-js/core/dist/parser-kit/support.d.ts': 'export {};',
      '/app/node_modules/@mermaid-js/core/dist/layout/layered/sides.d.ts': 'export {};',
      '/app/node_modules/@mermaid-js/core/dist/internal.d.ts': 'export {};',
      '/app/node_modules/mermaid/package.json': mermaidJson,
      '/app/node_modules/mermaid/dist/index.d.ts': 'export {};',
      '/app/node_modules/mermaid/dist/slim.d.ts': 'export {};',
      '/app/node_modules/mermaid/dist/fonts/font-table.d.ts': 'export {};',
      '/app/node_modules/mermaid/dist/api.d.ts': 'export {};',
      '/app/node_modules/@mermaid-js/mermaid-base/package.json': baseJson,
      '/app/node_modules/@mermaid-js/mermaid-base/dist/index.d.ts': 'export {};',
      '/app/node_modules/@mermaid-js/mermaid-base/dist/internal.d.ts': 'export {};',
      '/app/node_modules/@mermaid-js/mermaid-max/package.json': maxJson,
      '/app/node_modules/@mermaid-js/mermaid-max/dist/index.d.ts': 'export {};',
      '/app/node_modules/@mermaid-js/layout-grid/package.json': gridJson,
      '/app/node_modules/@mermaid-js/layout-grid/dist/index.d.ts': 'export {};',
      '/app/node_modules/@mermaid-js/layout-grid/dist/plugin.d.ts': 'export {};',
      '/app/node_modules/@mermaid-js/shared/package.json': sharedJson,
      '/app/node_modules/@mermaid-js/shared/dist/layout/index.d.ts': 'export {};',
    };
    const host: ts.ModuleResolutionHost = {
      fileExists: (f) => Object.hasOwn(files, f),
      readFile: (f) => files[f],
      directoryExists: (d) =>
        Object.keys(files).some((k) => k.startsWith(d.endsWith('/') ? d : `${d}/`)),
      getCurrentDirectory: () => '/app',
      getDirectories: () => [],
    };
    const resolveNode10 = (specifier: string) =>
      ts.nodeModuleNameResolver(
        specifier,
        '/app/index.ts',
        { moduleResolution: ts.ModuleResolutionKind.Node10, resolveJsonModule: true },
        host
      ).resolvedModule?.resolvedFileName;

    expect(resolveNode10('mermaid')).toBe('/app/node_modules/mermaid/dist/index.d.ts');
    expect(resolveNode10('mermaid/slim')).toBe('/app/node_modules/mermaid/dist/slim.d.ts');
    expect(resolveNode10('mermaid/fonts/recursive.json')).toBe(
      '/app/node_modules/mermaid/dist/fonts/font-table.d.ts'
    );
    expect(resolveNode10('mermaid/api')).toBeUndefined();
    expect(resolveNode10('@mermaid-js/core')).toBe(
      '/app/node_modules/@mermaid-js/core/dist/index.d.ts'
    );
    expect(resolveNode10('@mermaid-js/core/config')).toBe(
      '/app/node_modules/@mermaid-js/core/dist/config/index.d.ts'
    );
    expect(resolveNode10('@mermaid-js/core/parser-kit/support')).toBe(
      '/app/node_modules/@mermaid-js/core/dist/parser-kit/support.d.ts'
    );
    expect(resolveNode10('@mermaid-js/core/layout/sides')).toBe(
      '/app/node_modules/@mermaid-js/core/dist/layout/layered/sides.d.ts'
    );
    expect(resolveNode10('@mermaid-js/core/internal')).toBeUndefined();
    expect(resolveNode10('@mermaid-js/shared')).toBeUndefined();
    expect(resolveNode10('@mermaid-js/shared/layout')).toBe(
      '/app/node_modules/@mermaid-js/shared/dist/layout/index.d.ts'
    );
    expect(resolveNode10('@mermaid-js/mermaid-base')).toBe(
      '/app/node_modules/@mermaid-js/mermaid-base/dist/index.d.ts'
    );
    expect(resolveNode10('@mermaid-js/mermaid-base/internal')).toBe(
      '/app/node_modules/@mermaid-js/mermaid-base/dist/internal.d.ts'
    );
    expect(resolveNode10('@mermaid-js/mermaid-max')).toBe(
      '/app/node_modules/@mermaid-js/mermaid-max/dist/index.d.ts'
    );
    expect(resolveNode10('@mermaid-js/layout-grid')).toBe(
      '/app/node_modules/@mermaid-js/layout-grid/dist/index.d.ts'
    );
    expect(resolveNode10('@mermaid-js/layout-grid/plugin')).toBe(
      '/app/node_modules/@mermaid-js/layout-grid/dist/plugin.d.ts'
    );
  });

  it('lists the distribution tiers and layout-grid in topological publish order (mermaid-js/mermaid-v13#1722)', () => {
    const order = published.map((p) => p.manifest.name);
    const at = (name: string) => {
      const i = order.indexOf(name);
      expect(i, `${name} in publishedPackages`).toBeGreaterThanOrEqual(0);
      return i;
    };
    expect(at('@mermaid-js/core')).toBeLessThan(at('@mermaid-js/mermaid-base'));
    expect(at('@mermaid-js/core')).toBeLessThan(at('@mermaid-js/layout-grid'));
    expect(at('@mermaid-js/mermaid-base')).toBeLessThan(at('mermaid'));
    expect(at('mermaid')).toBeLessThan(at('@mermaid-js/mermaid-max'));
    expect(at('@mermaid-js/layout-grid')).toBeLessThan(at('@mermaid-js/mermaid-max'));
    expect(at('@mermaid-js/mermaid-base')).toBeLessThan(at('@mermaid-js/mermaid-max'));
  });

  it('mermaid exports its CDN bundle files', () => {
    const mermaid = readRawManifest(join(ROOT, 'packages', 'mermaid'));
    expect(mermaid.exports?.['./dist/mermaid.js']).toBe('./dist/mermaid.js');
    expect(mermaid.exports?.['./dist/mermaid.min.js']).toBe('./dist/mermaid.min.js');
    expect(mermaid.exports?.['./dist/mermaid.esm.mjs']).toBe('./dist/mermaid.esm.mjs');
    expect(mermaid.exports?.['./dist/mermaid.esm.min.mjs']).toBe('./dist/mermaid.esm.min.mjs');
    expect(mermaid.exports?.['./dist/mermaid.core.mjs']).toBe('./dist/mermaid.core.mjs');
  });

  it('mermaid-max exports its lazy ESM CDN bundle files', () => {
    const max = readRawManifest(join(ROOT, 'packages', 'mermaid-max'));
    expect(max.exports?.['./dist/mermaid-max.esm.mjs']).toBe('./dist/mermaid-max.esm.mjs');
    expect(max.exports?.['./dist/mermaid-max.esm.min.mjs']).toBe('./dist/mermaid-max.esm.min.mjs');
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
      '@mermaid-js/mermaid-max',
      'mermaid',
    ]);
  });
});
