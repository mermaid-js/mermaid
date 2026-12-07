import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readManifest } from '@mermaid-js/core';
import { createMermaid } from 'mermaid';
import { configFragment } from './generated/config-fragment.ts';
import tidyTreeLayouts, { tidyTreeExtension } from './index.ts';
import { note } from './notes.ts';
import * as eager from './plugin.ts';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  mermaid: unknown;
  private?: boolean;
  license?: string;
  files?: string[];
  dependencies?: unknown;
  peerDependencies: unknown;
};

const REPO_ROOT = new URL('../../../', import.meta.url);

const readFixture = (relativePath: string): string =>
  readFileSync(new URL(relativePath, REPO_ROOT), 'utf8');

const MINDMAP_FIXTURE = readFixture('e2e/diagrams/mindmap/pr-check/simple-mindmap.mmd');

const wbs = (dir: 'TB' | 'BT' | 'LR' | 'RL'): string =>
  [
    `flowchart ${dir}`,
    '  Root[Project Plan] --> A[Discovery]',
    '  Root --> B[Delivery]',
    '  A --> A1[Interviews]',
    '  A --> A2[Prototype]',
    '  A --> A3[Validation]',
    '  B --> B1[Release]',
  ].join('\n');

const withTidyTree = (source: string, extraConfig = ''): string =>
  `---\nconfig:\n  layout: tidy-tree\n${extraConfig}---\n${source}\n`;

const registered = (): ReturnType<typeof createMermaid> => {
  const m = createMermaid();
  m.registerLayoutLoaders(tidyTreeLayouts);
  return m;
};

describe('the layout manifest and package contract (D171, D177)', () => {
  it('validates the mermaid layout manifest with readManifest', () => {
    expect(readManifest(pkg.mermaid)).toEqual({
      plugin: 'layout',
      names: ['tidy-tree'],
      entry: './dist/index.js',
      config: './dist/plugin.js',
    });
  });

  it('registers the single layout name tidy-tree carrying config and extension', () => {
    expect(tidyTreeLayouts).toHaveLength(1);
    expect(tidyTreeLayouts[0]?.name).toBe('tidy-tree');
    expect(tidyTreeLayouts[0]?.config).toBe(configFragment);
    expect(tidyTreeLayouts[0]?.extension).toBe(tidyTreeExtension);
    expect(tidyTreeExtension.id).toBe('layout-tidy-tree');
  });

  it('exports config and extension from the eager ./plugin module without exporting the engine', () => {
    expect(Object.keys(eager).sort()).toEqual(['config', 'extension']);
    expect(eager.config).toBe(configFragment);
    expect(eager.extension).toBe(tidyTreeExtension);
  });

  it('has zero runtime dependencies and ships THIRD_PARTY_NOTICES with MIT attribution', () => {
    expect(pkg.private).toBeUndefined();
    expect(pkg.license).toBe('MIT');
    expect(pkg.dependencies).toBeUndefined();
    expect(pkg.peerDependencies).toEqual({ '@mermaid-js/core': 'workspace:*' });
    expect(pkg.files).toContain('THIRD_PARTY_NOTICES');
    const noticesPath = new URL('../THIRD_PARTY_NOTICES', import.meta.url);
    expect(existsSync(noticesPath)).toBe(true);
    const notices = readFileSync(noticesPath, 'utf8');
    expect(notices).toContain('van der Ploeg');
    expect(notices).toContain('non-layered-tidy-tree-layout');
    expect(notices).toContain('MIT License');
  });

  it('activates through registerExternalDiagrams identically to registerLayoutLoaders', async () => {
    const doc = withTidyTree(wbs('TB'));
    const byManifest = createMermaid();
    await byManifest.registerExternalDiagrams([
      {
        manifest: pkg.mermaid,
        load: () => import('./index.ts'),
        config: eager.config,
        extension: eager.extension,
      },
    ]);
    const r = await byManifest.render('d', doc);
    expect(r.warnings).toEqual([]);
    expect(r.svg).toBe((await registered().render('d', doc)).svg);
  });
});

describe('layout: tidy-tree through mermaid public API', () => {
  it.each(['TB', 'BT', 'LR', 'RL'] as const)(
    'renders a %s flowchart deterministically, warning-free, and distinct from layered',
    async (dir) => {
      const flow = wbs(dir);
      const doc = withTidyTree(flow);
      const m = registered();
      const first = await m.render('d', doc);
      const second = await m.render('d', doc);
      const layered = await m.render('d', flow);

      expect(first.warnings).toEqual([]);
      expect(first.svg).toContain('<svg');
      expect(first.svg).toContain('Project Plan');
      expect(first.svg).toContain('Validation');
      expect(second.svg).toBe(first.svg);
      expect(first.svg).not.toBe(layered.svg);
    }
  );

  it('changes no default layout for diagrams that do not select tidy-tree (D127, R-LAYOUT-7)', async () => {
    const flow = wbs('TB');
    const plain = await createMermaid().render('d', flow);
    const withPlugin = await registered().render('d', flow);
    expect(withPlugin.warnings).toEqual([]);
    expect(withPlugin.svg).toBe(plain.svg);
  });

  it('loads the engine lazily: never on default SVG flowchart or mindmap renders, only when layout: tidy-tree is selected', async () => {
    let loaderCalls = 0;
    const m = createMermaid();
    m.registerLayoutLoaders(
      tidyTreeLayouts.map((entry) => ({
        ...entry,
        loader: () => {
          loaderCalls++;
          return entry.loader();
        },
      }))
    );

    const defaultFlow = await m.render('d', wbs('TB'));
    expect(defaultFlow.warnings).toEqual([]);
    expect(loaderCalls).toBe(0);

    const defaultMindmap = await m.render('d', MINDMAP_FIXTURE);
    expect(defaultMindmap.warnings).toEqual([]);
    expect(loaderCalls).toBe(0);

    const tidyFlow = await m.render('d', withTidyTree(wbs('TB')));
    expect(tidyFlow.warnings).toEqual([]);
    expect(loaderCalls).toBe(1);

    const tidyMindmap = await m.render('d', MINDMAP_FIXTURE, {
      config: { layout: 'tidy-tree' },
    });
    expect(tidyMindmap.warnings).toEqual([]);
    expect(loaderCalls).toBe(1);
  });

  it('recognizes tidyTree.orientation in config without warning while registered (D153)', async () => {
    const doc = withTidyTree(wbs('TB'), '  tidyTree:\n    orientation: auto\n');
    const r = await registered().render('d', doc);
    expect(r.warnings).toEqual([]);
  });

  it('forces two-sided layout on a flowchart when tidyTree.orientation is two-sided', async () => {
    const m = registered();
    const auto = await m.render(
      'd',
      withTidyTree(wbs('TB'), '  tidyTree:\n    orientation: auto\n')
    );
    const twoSided = await m.render(
      'd',
      withTidyTree(wbs('TB'), '  tidyTree:\n    orientation: two-sided\n')
    );
    const repeat = await m.render(
      'd',
      withTidyTree(wbs('TB'), '  tidyTree:\n    orientation: two-sided\n')
    );

    expect(twoSided.warnings).toEqual([]);
    expect(twoSided.svg).toContain('Project Plan');
    expect(twoSided.svg).toContain('Validation');
    expect(twoSided.svg).toBe(repeat.svg);
    expect(twoSided.svg).not.toBe(auto.svg);
  });

  it.each(['TB', 'BT', 'LR', 'RL'] as const)(
    'overrides a flowchart direction when tidyTree.orientation is %s',
    async (orientation) => {
      const declared: 'TB' | 'LR' = orientation === 'TB' ? 'LR' : 'TB';
      const m = registered();
      const overridden = await m.render(
        'd',
        withTidyTree(wbs(declared), `  tidyTree:\n    orientation: ${orientation}\n`)
      );
      const native = await m.render('d', withTidyTree(wbs(orientation)));

      expect(overridden.warnings).toEqual([]);
      expect(overridden.svg).toBe(native.svg);
    }
  );

  it.each([
    ['unknown string', 'diagonal'],
    ['wrong case', 'tb'],
    ['number', '42'],
    ['boolean', 'true'],
  ])(
    'falls back to auto and emits exactly one TIDY_TREE_CONFIG_IGNORED warning for %s orientation',
    async (_label, invalid) => {
      const m = registered();
      const auto = await m.render(
        'd',
        withTidyTree(wbs('LR'), '  tidyTree:\n    orientation: auto\n')
      );
      const badDoc = withTidyTree(wbs('LR'), `  tidyTree:\n    orientation: ${invalid}\n`);
      const first = await m.render('d', badDoc);
      const second = await m.render('d', badDoc);
      const cleanAfter = await m.render('d', withTidyTree(wbs('LR')));

      expect(first.svg).toBe(auto.svg);
      expect(second.svg).toBe(first.svg);
      expect(first.warnings.map((w) => w.code)).toEqual(['TIDY_TREE_CONFIG_IGNORED']);
      expect(second.warnings).toEqual(first.warnings);
      expect(cleanAfter.warnings).toEqual([]);
    }
  );

  it('supports tidyTree.orientation (auto, two-sided, TB, BT, LR, RL) on mindmap through render()', async () => {
    const m = registered();
    const renderMindmap = (orientation?: string) =>
      m.render('d', MINDMAP_FIXTURE, {
        config: {
          layout: 'tidy-tree',
          ...(orientation !== undefined ? { tidyTree: { orientation } } : {}),
        } as never,
      });

    const auto = await renderMindmap('auto');
    const twoSided = await renderMindmap('two-sided');
    expect(auto.warnings).toEqual([]);
    expect(twoSided.warnings).toEqual([]);
    expect(auto.svg).toContain('Photograph');
    expect(auto.svg).toContain('Mountains');
    expect(twoSided.svg).toBe(auto.svg);

    const directionalSvgs = new Set<string>();
    for (const dir of ['TB', 'BT', 'LR', 'RL'] as const) {
      const first = await renderMindmap(dir);
      const second = await renderMindmap(dir);
      expect(first.warnings).toEqual([]);
      expect(first.svg).toContain('Photograph');
      expect(first.svg).toContain('Mountains');
      expect(second.svg).toBe(first.svg);
      expect(first.svg).not.toBe(auto.svg);
      directionalSvgs.add(first.svg);
    }
    expect(directionalSvgs.size).toBe(4);
  });

  it.each([
    ['unknown string', 'diagonal'],
    ['wrong case', 'tb'],
    ['number', 42],
    ['boolean', true],
  ])(
    'falls back to auto and emits one TIDY_TREE_CONFIG_IGNORED warning on mindmap for %s orientation',
    async (_label, invalid) => {
      const m = registered();
      const auto = await m.render('d', MINDMAP_FIXTURE, {
        config: { layout: 'tidy-tree', tidyTree: { orientation: 'auto' } } as never,
      });
      const bad = await m.render('d', MINDMAP_FIXTURE, {
        config: { layout: 'tidy-tree', tidyTree: { orientation: invalid } } as never,
      });
      const cleanAfter = await m.render('d', MINDMAP_FIXTURE, {
        config: { layout: 'tidy-tree' },
      });

      expect(bad.svg).toBe(auto.svg);
      expect(bad.warnings.map((w) => w.code)).toEqual(['TIDY_TREE_CONFIG_IGNORED']);
      expect(cleanAfter.warnings).toEqual([]);
    }
  );

  it('renders synchronously via renderSync() after preload() and after prepare() (D172)', async () => {
    const doc = withTidyTree(wbs('LR'));
    const expected = (await registered().render('d', doc)).svg;

    const viaPreload = registered();
    await viaPreload.preload({ types: ['flowchart'], layouts: ['tidy-tree'] });
    const preloaded = viaPreload.renderSync(doc, { id: 'd' });
    expect(preloaded.warnings).toEqual([]);
    expect(preloaded.svg).toBe(expected);

    const viaPrepare = registered();
    await viaPrepare.prepare(doc);
    const prepared = viaPrepare.renderSync(doc, { id: 'd' });
    expect(prepared.warnings).toEqual([]);
    expect(prepared.svg).toBe(expected);
  });

  it('keeps layered for format: ascii, emits only ASCII_DROPPED, and never loads the engine (D179)', async () => {
    let loaded = false;
    const m = createMermaid();
    m.registerLayoutLoaders(
      tidyTreeLayouts.map((entry) => ({
        ...entry,
        loader: () => {
          loaded = true;
          return entry.loader();
        },
      }))
    );
    const flow = wbs('TB');
    const r = await m.render('t', withTidyTree(flow), { format: 'ascii' });
    const plain = await createMermaid().render('t', flow, { format: 'ascii' });

    expect(r.text).toBe(plain.text);
    expect(r.warnings.map((w) => [w.code, w.feature])).toEqual([['ASCII_DROPPED', 'layout']]);
    expect(r.warnings[0]?.message).toContain('"tidy-tree"');
    expect(loaded).toBe(false);
  });

  it('drains per-render notes via tidyTreeExtension.postLayout without leaking across renders', () => {
    const configA = {};
    const configB = {};
    const warningsA: { code: string; message: string }[] = [];
    const warningsB: { code: string; message: string }[] = [];
    note(configA, { code: 'TIDY_TREE_TEST', message: 'once' });
    note(configA, { code: 'TIDY_TREE_TEST', message: 'duplicate code ignored' });

    const ctxA = {
      config: configA,
      warn: (w: { code: string; message: string }) => warningsA.push(w),
    };
    const ctxB = {
      config: configB,
      warn: (w: { code: string; message: string }) => warningsB.push(w),
    };

    tidyTreeExtension.postLayout?.({} as never, ctxA as never);
    tidyTreeExtension.postLayout?.({} as never, ctxA as never);
    tidyTreeExtension.postLayout?.({} as never, ctxB as never);

    expect(warningsA).toEqual([{ code: 'TIDY_TREE_TEST', message: 'once' }]);
    expect(warningsB).toEqual([]);
  });
});

describe('layout: tidy-tree across graph diagram types and unsupported hints', () => {
  it.each(['stepBefore', 'stepAfter', 'linear'] as const)(
    'renders flowchart with curve: %s and nested subgraphs deterministically and warning-free',
    async (curve) => {
      const source = [
        'flowchart TB',
        '  Root[Platform] -->|owns| A1[API]',
        '  Root -->|owns| B1[Worker]',
        '  subgraph Backend["Backend Services"]',
        '    subgraph Core["Core Layer"]',
        '      A1 --> A2[Auth]',
        '      A1 --> A3[Billing]',
        '    end',
        '  end',
        '  subgraph Async["Async Jobs"]',
        '    B1 --> B2[Queue]',
        '  end',
        '  B2 -.-> A2',
      ].join('\n');
      const doc = withTidyTree(source, `  flowchart:\n    curve: ${curve}\n`);
      const m = registered();
      const first = await m.render('d', doc);
      const second = await m.render('d', doc);

      expect(first.warnings).toEqual([]);
      expect(first.svg).toContain('<svg');
      expect(first.svg).toContain('Backend Services');
      expect(first.svg).toContain('Async Jobs');
      expect(first.svg).toContain('Platform');
      expect(second.svg).toBe(first.svg);
    }
  );

  it.each([
    [
      'class',
      'e2e/diagrams/class-diagram/pr-check/2-should-render-a-simple-class-diagrams-with-cardinality-3.mmd',
      ['Class01', 'AveryLongClass', 'Class10'],
    ],
    [
      'state',
      'e2e/diagrams/state-diagram-v2/pr-check/v2-should-render-composite-states.mmd',
      ['NotShooting', 'Idle', 'Configuring'],
    ],
    [
      'er',
      'e2e/diagrams/er-diagram/pr-check/1433-should-render-a-simple-er-diagram-with-a-title.mmd',
      ['CUSTOMER', 'ORDER', 'LINE-ITEM'],
    ],
    [
      'requirement',
      'e2e/diagrams/requirement/pr-check/sample.mmd',
      ['test_req', 'test_entity', 'test_entity2'],
    ],
    [
      'usecase',
      'e2e/diagrams/usecase/nightly-check/01-basic-use-cases.mmd',
      ['Customer', 'Browse catalog', 'Place order'],
    ],
    [
      'agentflow',
      'e2e/diagrams/agentflow/pr-check/1-should-render-nested-flow-containers.mmd',
      ['Code Review Agent', 'Receive PR', 'Evaluate'],
    ],
  ])(
    'renders %s fixture deterministically with zero warnings under layout: tidy-tree',
    async (_kind, fixturePath, expectedText) => {
      const source = readFixture(fixturePath);
      const m = registered();
      const first = await m.render('d', source, { config: { layout: 'tidy-tree' } });
      const second = await m.render('d', source, { config: { layout: 'tidy-tree' } });

      expect(first.warnings).toEqual([]);
      expect(first.svg).toContain('<svg');
      for (const token of expectedText) {
        expect(first.svg).toContain(token);
      }
      expect(second.svg).toBe(first.svg);
    }
  );

  it('surfaces LAYOUT_PIN_IGNORED when a diagram pins a node under layout: tidy-tree', async () => {
    const pinned = withTidyTree('flowchart TB\n  A@{ x: 40, y: 120 } --> B\n  A --> C');
    const unpinned = withTidyTree('flowchart TB\n  A --> B\n  A --> C');
    const m = registered();
    const pinnedResult = await m.render('d', pinned);
    const unpinnedResult = await m.render('d', unpinned);

    expect(pinnedResult.warnings.map((w) => w.code)).toEqual(['LAYOUT_PIN_IGNORED']);
    expect(pinnedResult.svg).toBe(unpinnedResult.svg);
  });

  it('surfaces LAYOUT_PORT_IGNORED when a diagram uses explicit edge ports under layout: tidy-tree', async () => {
    const doc = withTidyTree('json\n{\n  "user": { "name": "Ada" },\n  "role": { "id": 1 }\n}');
    const r = await registered().render('d', doc);

    expect(r.svg).toContain('<svg');
    expect(r.svg).toContain('Ada');
    expect(r.warnings.map((w) => w.code)).toEqual(['LAYOUT_PORT_IGNORED']);
  });
});
