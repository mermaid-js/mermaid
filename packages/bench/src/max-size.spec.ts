/**
 * Distribution-tier and optional-layout size gates (mermaid-js/mermaid-v13#1720; D910, D911):
 * - `@mermaid-js/mermaid-max`'s entry static import closure stays within its committed budget
 *   (`packages/mermaid-max/size-budget.json`) and pulls in zero diagram chunks and zero plugin or
 *   layout engine bodies (the full CDN folder is deliberately out of scope).
 * - `@mermaid-js/mermaid-base`'s static import closure stays at or below `mermaid`'s core closure
 *   with zero diagram packages.
 * - `@mermaid-js/layout-grid` stands alone (core external, zero foreign inputs) and keeps its
 *   layout engine lazy behind the tiny loader entry.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import gridLayouts from '@mermaid-js/layout-grid';
import mermaidBase, { createMermaid as createBaseMermaid } from '@mermaid-js/mermaid-base';
import mermaidMax from '@mermaid-js/mermaid-max';
import type { ClosureSize } from './size-budget.ts';
import {
  checkBudget,
  chunkOf,
  closureSize,
  flowchartClosureSize,
  measureMaxSize,
  measureStaticClosure,
  readMaxSizeBudget,
  readSizeBudget,
} from './size-budget.ts';
import type { StandalonePackageSize } from './tier-sizes.ts';
import {
  MAX_PLUGIN_AND_LAYOUT_ENGINES,
  measureLayoutGridSize,
  measureMermaidBaseSize,
  staticClosureInputs,
} from './tier-sizes.ts';

const coreBudget = readSizeBudget();
const maxBudget = readMaxSizeBudget();
const tightMax = readMaxSizeBudget(
  new URL('./__fixtures__/max-size-budget-70kb.json', import.meta.url)
);

let core: ClosureSize;
let max: ClosureSize;
let base: ClosureSize;
let grid: StandalonePackageSize;
const gridOutdir = mkdtempSync(join(tmpdir(), 'bench-grid-'));

beforeAll(async () => {
  [core, max, base, grid] = await Promise.all([
    measureStaticClosure(coreBudget.core.entry),
    measureStaticClosure(maxBudget.entry.entry),
    measureMermaidBaseSize(),
    measureLayoutGridSize(gridOutdir),
  ]);
}, 120_000);

afterAll(() => {
  rmSync(gridOutdir, { recursive: true, force: true });
});

describe('mermaid-max entry size budget (D911, mermaid-js/mermaid-v13#1720)', () => {
  it('measures packages/mermaid-max/src/cdn.ts and keeps diagrams, plugins and layout bodies lazy', () => {
    expect(maxBudget.entry.entry).toBe('packages/mermaid-max/src/cdn.ts');
    expect(max.size.source).toBe('static');
    const closurePaths = max.size.files.map((f) => f.path);
    expect(closurePaths[0]).toBe(max.bundle.entryFile);

    const staticInputs = staticClosureInputs(max);
    // Zero diagram packages in the initial static closure.
    expect(staticInputs.filter((p) => p.startsWith('packages/diagram-'))).toEqual([]);
    // Zero plugin or layout engine bodies in the initial static closure; each lives in a lazy chunk.
    for (const engineEntry of MAX_PLUGIN_AND_LAYOUT_ENGINES) {
      expect(staticInputs, `${engineEntry} must stay out of static closure`).not.toContain(
        engineEntry
      );
      const lazyChunk = chunkOf(max.bundle, engineEntry);
      expect(lazyChunk, `${engineEntry} must have a lazy chunk`).toBeDefined();
      expect(closurePaths).not.toContain(lazyChunk);
    }
  });

  it('shares layered with graph diagrams and keeps it out of startup and custom layouts', () => {
    const engine = 'packages/core/src/layout/layered/layered.ts';
    for (const entry of [base, core, max]) expect(staticClosureInputs(entry)).not.toContain(engine);
    for (const { bundle } of [core, max]) {
      const inputs = (id: string) => {
        const path = chunkOf(bundle, `packages/diagram-${id}/src/index.ts`);
        expect(path, id).toBeDefined();
        return staticClosureInputs({ bundle, size: closureSize(bundle, [path!]) });
      };
      // Mindmap needs the fallback even though its default is tree. C4 calls layered directly.
      for (const id of ['flowchart', 'mindmap', 'c4']) expect(inputs(id), id).toContain(engine);
      for (const id of ['pie', 'sequence', 'block']) expect(inputs(id), id).not.toContain(engine);
    }
  });

  it('loads classic geometry with the classic theme and keeps it out of both entries', () => {
    const geometry = 'packages/core/src/theme/specs/classic-geometry.ts';
    for (const entry of [core, max]) {
      expect(staticClosureInputs(entry)).not.toContain(geometry);
      const { bundle } = entry;
      const classic = chunkOf(bundle, 'packages/core/src/theme/specs/classic.ts');
      expect(classic).toBeDefined();
      const size = closureSize(bundle, [classic!]);
      expect(staticClosureInputs({ bundle, size })).toContain(geometry);
    }
  });

  it('keeps the lazy helper groups together and splits off extension helpers in Max', () => {
    const diagram = [
      'packages/core/src/parser-kit/index.ts',
      'packages/shared/src/parser/support.ts',
      'packages/shared/src/parser/drop.ts',
      'packages/shared/src/svg/document.ts',
      'packages/core/src/text/tags-only.ts',
      'packages/core/src/text/markdown-warning.ts',
    ];
    const extension = [
      'packages/core/src/svg/index.ts',
      'packages/core/src/text/index.ts',
      'packages/core/src/parser-kit/ast.ts',
    ];
    const chunks = (entry: ClosureSize) => Object.values(entry.bundle.graph).map((f) => f.inputs);
    const combined = [...diagram, ...extension];
    expect(chunks(core)).toContainEqual(expect.arrayContaining(combined));
    const maxChunks = chunks(max);
    expect(maxChunks).toContainEqual(expect.arrayContaining(diagram));
    expect(maxChunks).toContainEqual(expect.arrayContaining(extension));
    expect(maxChunks).not.toContainEqual(expect.arrayContaining(combined));
  });

  it('loads diagram parsers and styling with flowchart, outside both CDN entries', () => {
    for (const entry of [core, max]) {
      const initial = staticClosureInputs(entry);
      const { bundle } = entry;
      const loaded = staticClosureInputs({ bundle, size: flowchartClosureSize(bundle) });
      for (const name of [
        'text/label',
        'text/image-label',
        'text/link-label',
        'text/font-size',
        'svg/declarations',
        'svg/url',
        'parser-kit/unicode-table',
        'parser-kit/expected',
      ]) {
        const path = `packages/core/src/${name}.ts`;
        expect(initial).not.toContain(path);
        expect(loaded).toContain(path);
      }
    }
  });

  it('preloads extensions without the diagram parser and document renderer', () => {
    const { bundle } = max;
    for (const entry of MAX_PLUGIN_AND_LAYOUT_ENGINES.filter((p) =>
      p.startsWith('packages/plugin-')
    )) {
      const size = closureSize(bundle, [chunkOf(bundle, entry)!]);
      const inputs = staticClosureInputs({ bundle, size });
      expect(inputs, entry).not.toContain('packages/core/src/parser-kit/unicode-table.ts');
      expect(inputs, entry).not.toContain('packages/shared/src/svg/document.ts');
    }
  });

  it('keeps the mermaid-max entry within the committed budget', () => {
    const check = checkBudget(max.size, maxBudget.entry);
    expect(check, check.detail).toMatchObject({ ok: true, limit: maxBudget.entry.gzipBytes });
  });

  it('fails the same measurement against a tighter fixture budget', () => {
    expect(tightMax.entry.gzipBytes).toBeLessThan(maxBudget.entry.gzipBytes);
    const check = checkBudget(max.size, tightMax.entry);
    expect(check.ok).toBe(false);
    expect(check.detail).toMatch(/over the .* budget/);
  });

  it('reports the budget entry closure through measureMaxSize()', async () => {
    expect((await measureMaxSize()).gzip).toBe(max.size.gzip);
    const other = await measureMaxSize(tightMax);
    expect(other.gzip).toBe((await measureStaticClosure(tightMax.entry.entry)).size.gzip);
    expect(other.gzip).not.toBe(max.size.gzip);
  }, 60_000);
});

describe('mermaid-base size (D910, mermaid-js/mermaid-v13#1720)', () => {
  it('stays at or below mermaid core with zero diagram packages', () => {
    expect(base.size.source).toBe('static');
    expect(base.size.gzip).toBeLessThanOrEqual(core.size.gzip);
    const staticInputs = staticClosureInputs(base);
    expect(staticInputs.filter((p) => p.startsWith('packages/diagram-'))).toEqual([]);
  });
});

describe('layout-grid size (D914, mermaid-js/mermaid-v13#1720)', () => {
  it('stands alone with core external and keeps the engine lazy behind its loader entry', () => {
    expect(grid.foreign).toEqual([]);
    expect(grid.entry.gzip).toBeGreaterThan(0);
    expect(grid.engine.gzip).toBeGreaterThan(grid.entry.gzip);
  });
});

describe('bench workspace entries for the new packages', () => {
  it('exposes mermaid-base, mermaid-max and layout-grid through their public seams', () => {
    expect(typeof mermaidBase.render).toBe('function');
    expect(typeof mermaidBase.registerPlugins).toBe('function');
    expect(typeof createBaseMermaid).toBe('function');
    expect(typeof mermaidMax.render).toBe('function');
    expect(gridLayouts.map((l) => l.name)).toEqual(['grid']);
  });
});
