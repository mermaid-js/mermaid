import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readManifest } from '@mermaid-js/core';
import { createMermaid, NotLoadedError, type MermaidError } from 'mermaid';
import { configFragment } from './generated/config-fragment.ts';
import gridLayouts from './index.ts';
import * as eager from './plugin.ts';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  mermaid: unknown;
  private?: boolean;
  license?: string;
  files?: string[];
  dependencies?: unknown;
  peerDependencies: unknown;
};

const FLOW = 'flowchart LR\n  A@{ row: 2, column: 1 } --> B@{ row: 1, column: 1 }\n';
const GRID_FLOW = `---\nconfig:\n  layout: grid\n---\n${FLOW}`;

const registered = (): ReturnType<typeof createMermaid> => {
  const m = createMermaid();
  m.registerLayoutLoaders(gridLayouts);
  return m;
};

describe('the layout manifest and package contract (D171, D177, #1711)', () => {
  it('validates the mermaid layout manifest with readManifest', () => {
    expect(readManifest(pkg.mermaid)).toEqual({
      plugin: 'layout',
      names: ['grid'],
      entry: './dist/index.js',
      config: './dist/plugin.js',
    });
  });

  it('registers the single layout name grid carrying its config fragment', () => {
    expect(gridLayouts).toHaveLength(1);
    expect(gridLayouts[0]?.name).toBe('grid');
    expect(gridLayouts[0]?.config).toBe(configFragment);
  });

  it('exports only config from the eager ./plugin module without exporting the engine', () => {
    expect(Object.keys(eager).sort()).toEqual(['config']);
    expect(eager.config).toBe(configFragment);
  });

  it('is a public MIT package with zero runtime dependencies', () => {
    expect(pkg.private).toBeUndefined();
    expect(pkg.license).toBe('MIT');
    expect(pkg.dependencies).toBeUndefined();
    expect(pkg.peerDependencies).toEqual({ '@mermaid-js/core': 'workspace:*' });
    expect(pkg.files).toEqual(['dist']);
  });

  it('activates through registerExternalDiagrams identically to registerLayoutLoaders', async () => {
    const byManifest = createMermaid();
    await byManifest.registerExternalDiagrams([
      {
        manifest: pkg.mermaid,
        load: () => import('./index.ts'),
        config: eager.config,
      },
    ]);
    const r = await byManifest.render('d', GRID_FLOW);
    expect(r.warnings).toEqual([]);
    expect(r.svg).toBe((await registered().render('d', GRID_FLOW)).svg);
  });
});

describe('layout: grid through mermaid public API', () => {
  it('lays out a flowchart by its inline placements, deterministically and distinct from layered', async () => {
    const m = registered();
    const first = await m.render('f', GRID_FLOW);
    const second = await m.render('f', GRID_FLOW);
    const byLayered = await m.render('f', FLOW);
    expect(first.warnings).toEqual([]);
    expect(first.svg).not.toMatch(/NaN/);
    expect(second.svg).toBe(first.svg);
    expect(first.svg).not.toBe(byLayered.svg);
  });

  it('changes no default layout for diagrams that do not select grid (R-LAYOUT-7)', async () => {
    const plain = await createMermaid().render('f', FLOW);
    const withPlugin = await registered().render('f', FLOW);
    expect(withPlugin.warnings).toEqual([]);
    expect(withPlugin.svg).toBe(plain.svg);
  });

  it('loads the engine lazily: never on default renders, only once when layout: grid is selected', async () => {
    let loaderCalls = 0;
    const m = createMermaid();
    m.registerLayoutLoaders(
      gridLayouts.map((entry) => ({
        ...entry,
        loader: () => {
          loaderCalls++;
          return entry.loader();
        },
      }))
    );

    expect((await m.render('f', FLOW)).warnings).toEqual([]);
    expect(loaderCalls).toBe(0);

    expect((await m.render('f', GRID_FLOW)).warnings).toEqual([]);
    expect(loaderCalls).toBe(1);

    expect((await m.render('f', GRID_FLOW)).warnings).toEqual([]);
    expect(loaderCalls).toBe(1);
  });

  it('throws NotLoadedError from renderSync before prepare() and draws identically after', async () => {
    const m = registered();
    await m.preload({ types: ['flowchart'] });
    expect(() => m.renderSync(GRID_FLOW)).toThrow(NotLoadedError);
    await m.prepare(GRID_FLOW);
    const sync = m.renderSync(GRID_FLOW, { id: 'f' });
    expect(sync.warnings).toEqual([]);
    expect(sync.svg).toBe((await registered().render('f', GRID_FLOW)).svg);
  });

  it('reports grid warnings, and rejects bad coordinates or alignment conflicts with typed errors', async () => {
    const m = registered();
    const head = (section: string) => `---\nconfig:\n  layout: grid\n  grid:\n${section}---\n`;
    const warned = await m.render(
      'f',
      `${head('    placements:\n      Z: { row: 1, column: 1 }\n    nope: 1\n')}flowchart TB\n  A --> B\n`
    );
    expect(warned.warnings.map((w) => w.code)).toEqual([
      'CONFIG_UNKNOWN_KEY',
      'GRID_PLACEMENT_UNKNOWN_ID',
    ]);
    const bad = await m
      .render('f', `${head('    placements:\n      A: { row: 1.5 }\n')}flowchart TB\n  A --> B\n`)
      .catch((x: unknown) => x as MermaidError);
    expect((bad as MermaidError).diagnostics[0]?.code).toBe('GRID_INVALID_COORDINATE');
    const clash = await m
      .render(
        'f',
        `${head('    cellGap: 4\n')}flowchart TB\n  A@{ row: 1, column: 1, verticalAlign: top }\n  B@{ row: 1, column: 1, verticalAlign: bottom }\n`
      )
      .catch((x: unknown) => x as MermaidError);
    expect((clash as MermaidError).diagnostics[0]?.code).toBe('GRID_CELL_ALIGNMENT_CONFLICT');
  });

  // D877: W has a box against each of its sides, so no route leaves it.
  it('rejects an edge that has no route with a typed GRID_ROUTE_NOT_FOUND', async () => {
    const m = registered();
    const at = (id: string, row: number, column: number) =>
      `  ${id}@{ row: ${row}, column: ${column} }\n`;
    const text =
      `---\nconfig:\n  layout: grid\n  grid:\n    rowGap: 0\n    columnGap: 0\n---\nflowchart TB\n` +
      at('W', 2, 2) +
      at('N', 1, 2) +
      at('S', 3, 2) +
      at('L', 2, 1) +
      at('R', 2, 3) +
      at('Far', 1, 5) +
      '  W --> Far\n';
    const e = await m.render('f', text).catch((x: unknown) => x as MermaidError);
    expect((e as MermaidError).code).toBe('SEMANTIC');
    expect((e as MermaidError).diagnostics.map((d) => d.code)).toEqual(['GRID_ROUTE_NOT_FOUND']);
  });
});
