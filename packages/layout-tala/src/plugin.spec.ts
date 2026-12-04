// Mermaid's own code, under the MIT License: see the NOTICE file.

// #1466: `layout: tala` draws a flowchart through the public seam, in Node with no DOM, once
// the plugin is registered; the manifest activates it as `registerLayoutLoaders` does.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readManifest } from '@mermaid-js/core';
import { createMermaid } from 'mermaid';
import { talaEngineWith } from './adapter/engine.ts';
import { DEFAULT_RENDER_WORK_BUDGET } from './adapter/size-cap.ts';
import type { PipelineStage } from './engine/pipeline.ts';
import { DEFAULT_PIPELINE_STAGES } from './engine/stages.ts';
import { GoPanic } from './go-runtime/panic.ts';
import { MAX_TRANSACTION_WORK_UNITS } from './limits/work.ts';
import { configFragment } from './generated/config-fragment.ts';
import talaLayouts, { talaExtension } from './index.ts';
import * as eager from './plugin.ts';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  mermaid: unknown;
  private?: boolean;
  license?: string;
  files?: string[];
  dependencies?: unknown;
  peerDependencies: unknown;
};
const FLOW =
  'flowchart TD\n  A[Start] --> B{Choice}\n  B -->|yes| C[Done]\n  B -->|no| D[Again]\n  subgraph G [Group]\n    C\n    D\n  end\n  D --> A\n';
const withConfig = (config: string, flow = FLOW): string => `---\nconfig:\n${config}---\n${flow}`;
const TALA = withConfig('  layout: tala\n');

const registered = (): ReturnType<typeof createMermaid> => {
  const m = createMermaid();
  m.registerLayoutLoaders(talaLayouts);
  return m;
};

describe('layout: tala', () => {
  it('renders a flowchart with render()', async () => {
    const r = await registered().render('d', TALA);
    expect(r.warnings).toEqual([]);
    expect(r.svg).toContain('<svg');
    for (const label of ['Start', 'Choice', 'Done', 'Again', 'Group']) {
      expect(r.svg).toContain(label);
    }
  });

  it('lays the diagram out itself, not with layered', async () => {
    const m = registered();
    const tala = await m.render('d', TALA);
    const layered = await m.render('d', FLOW);
    expect(tala.svg).not.toBe(layered.svg);
  });

  it('renders with renderSync() once the layout is preloaded', async () => {
    const m = registered();
    await m.preload({ types: ['flowchart'], layouts: ['tala'] });
    const sync = m.renderSync(TALA, { id: 'd' });
    expect(sync.warnings).toEqual([]);
    expect(sync.svg).toBe((await m.render('d', TALA)).svg);
  });

  it('is unknown without the plugin, and layered draws', async () => {
    const r = await createMermaid().render('d', TALA);
    expect(r.warnings.map((w) => w.code)).toEqual(['LAYOUT_UNKNOWN']);
    expect(r.svg).toBe((await createMermaid().render('d', FLOW)).svg);
  });

  // Spec "Mapping": TALA routes at right angles, and the renderer applies the author's curve.
  it("draws TALA's routes with the author's curve", async () => {
    const paths = async (curve: string): Promise<string[]> => {
      const r = await registered().render(
        'd',
        withConfig(`  layout: tala\n  flowchart:\n    curve: ${curve}\n`)
      );
      return [...r.svg.matchAll(/class="edge [^"]*"[^>]*>\s*<path d="([^"]*)"/g)].map(
        (m) => m[1] as string
      );
    };
    const linear = await paths('linear');
    const basis = await paths('basis');
    expect(linear.length).toBeGreaterThan(0);
    expect(linear.every((d) => !/[CQ]/.test(d))).toBe(true);
    expect(basis.some((d) => d.includes('C'))).toBe(true);
  });

  // D179: text output lays out with layered and the cell profile, whatever layout is named.
  it('keeps layered for text output, with one ASCII_DROPPED, and never loads the engine', async () => {
    let loaded = false;
    const m = createMermaid();
    m.registerLayoutLoaders(
      talaLayouts.map((entry) => ({
        ...entry,
        loader: () => {
          loaded = true;
          return entry.loader();
        },
      }))
    );
    const r = await m.render('t', TALA, { format: 'ascii' });
    const plain = await createMermaid().render('t', FLOW, { format: 'ascii' });
    expect(r.text).toBe(plain.text);
    expect(r.warnings.map((w) => [w.code, w.feature])).toEqual([['ASCII_DROPPED', 'layout']]);
    expect(r.warnings[0]?.message).toContain('"tala"');
    expect(loaded).toBe(false);
  });

  it('gives the same drawing every time', async () => {
    const first = await registered().render('d', TALA);
    const second = await registered().render('d', TALA);
    expect(second.svg).toBe(first.svg);
  });
});

describe('the layout manifest (D177)', () => {
  it('names tala, the entry and the eager config module', () => {
    expect(readManifest(pkg.mermaid)).toEqual({
      plugin: 'layout',
      names: talaLayouts.map((l) => l.name),
      entry: './dist/index.js',
      config: './dist/plugin.js',
      supports: ['pin'],
    });
  });

  it('declares that it honours pins, on the loader and in the manifest (D775, D784)', () => {
    expect(talaLayouts.map((l) => l.supports)).toEqual([['pin']]);
    expect(readManifest(pkg.mermaid)).toMatchObject({ supports: talaLayouts[0]?.supports });
  });

  it('has a config module that exports the fragment and the extension', () => {
    expect(eager.config).toBe(configFragment);
    expect(eager.extension).toBe(talaExtension);
  });

  it('activates as registerLayoutLoaders does', async () => {
    const byManifest = createMermaid();
    await byManifest.registerExternalDiagrams([
      {
        manifest: pkg.mermaid,
        load: () => import('./index.ts'),
        config: eager.config,
        extension: eager.extension,
      },
    ]);
    const r = await byManifest.render('d', TALA);
    expect(r.warnings).toEqual([]);
    expect(r.svg).toBe((await registered().render('d', TALA)).svg);
  });

  it('depends on nothing but core, as a peer (D783)', () => {
    expect(pkg.dependencies).toBeUndefined();
    expect(pkg.peerDependencies).toEqual({ '@mermaid-js/core': 'workspace:*' });
  });
});

describe('the package (D783, D818)', () => {
  it('is private, and ships its LICENSE and NOTICE under its three licences', () => {
    expect(pkg.private).toBe(true);
    expect(pkg.license).toBe('MPL-2.0 AND BSD-3-Clause AND MIT');
    expect(pkg.files).toEqual(['dist', 'LICENSE', 'NOTICE']);
    const files = readdirSync(new URL('..', import.meta.url));
    expect(files.filter((f) => /^(licen[cs]e|notice|third_party)/i.test(f)).sort()).toEqual([
      'LICENSE',
      'NOTICE',
    ]);
  });

  it.each(['core', 'mermaid', 'shared'])(
    'is not named by %s, which is the same without it',
    (dir) => {
      const src = new URL(`../../${dir}/src/`, import.meta.url);
      const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(
        (f) => f.endsWith('.ts') && !f.endsWith('.spec.ts')
      );
      expect(files.length).toBeGreaterThan(10);
      expect(
        files.filter((f) => readFileSync(new URL(f, src), 'utf8').includes('layout-tala'))
      ).toEqual([]);
      const manifest = new URL(`../../${dir}/package.json`, import.meta.url);
      expect(existsSync(manifest)).toBe(true);
      expect(readFileSync(manifest, 'utf8')).not.toContain('layout-tala');
    }
  );
});

describe('tala.seeds', () => {
  const codes = async (seeds: string): Promise<string[]> => {
    const r = await registered().render(
      'd',
      withConfig(`  layout: tala\n  tala:\n    seeds: ${seeds}\n`)
    );
    expect(r.svg).toContain('Start');
    return r.warnings.map((w) => w.code);
  };

  it('takes a list of integers', async () => {
    expect(await codes('[7]')).toEqual([]);
    expect(await codes('[3, 3, 9, -4]')).toEqual([]);
  });

  it.each([
    ['an empty list', '[]'],
    ['more than 16 seeds', `[${Array.from({ length: 17 }, (_, i) => i).join(', ')}]`],
    ['a fraction', '[1, 2.5]'],
    ['text', '[one]'],
    ['a value that is not a list', '4'],
  ])('warns of %s and still draws with tala', async (_name, seeds) => {
    expect(await codes(seeds)).toEqual(['TALA_SEEDS_INVALID']);
  });
});

describe('the work budget', () => {
  const withEngine = (workLimit: number): ReturnType<typeof createMermaid> => {
    const m = createMermaid();
    m.registerLayoutLoaders([
      {
        name: 'tala',
        config: configFragment,
        extension: talaExtension,
        loader: () => Promise.resolve(talaEngineWith({ workLimit })),
      },
    ]);
    return m;
  };

  it('stops a run that exceeds it, warns, and falls back to layered', async () => {
    const r = await withEngine(3).render('d', TALA);
    expect(r.warnings).toEqual([
      {
        code: 'TALA_WORK_LIMIT',
        message:
          'TALA AutolayoutTransactions work exceeds limit 3; using the built-in layered engine.',
      },
    ]);
    expect(r.svg).toBe((await createMermaid().render('d', FLOW)).svg);
  });

  it('does not warn when the run stays inside it', async () => {
    const r = await withEngine(MAX_TRANSACTION_WORK_UNITS).render('d', TALA);
    expect(r.warnings).toEqual([]);
  });
});

describe('the render-wide work budget (D851, #1517)', () => {
  const withBudget = (workBudget: number): ReturnType<typeof createMermaid> => {
    const m = createMermaid();
    m.registerLayoutLoaders([
      {
        name: 'tala',
        config: configFragment,
        extension: talaExtension,
        supports: ['pin'],
        loader: () => Promise.resolve(talaEngineWith({ workBudget })),
      },
    ]);
    return m;
  };

  it('aborts TALA, warns TALA_WORK_LIMIT, and falls back to layered when exhausted', async () => {
    const r = await withBudget(500).render('d', TALA);
    expect(r.warnings).toEqual([
      {
        code: 'TALA_WORK_LIMIT',
        message: 'TALA render work budget exceeds limit 500; using the built-in layered engine.',
      },
    ]);
    expect(r.svg).toBe((await createMermaid().render('d', FLOW)).svg);
  });

  it('also warns LAYOUT_PIN_IGNORED when a pinned diagram exhausts the render budget', async () => {
    const pinned = 'flowchart TD\n  A@{ x: 0, y: 0 }\n  B@{ x: 200, y: 0 }\n  A --> B\n';
    const r = await withBudget(500).render('d', withConfig('  layout: tala\n', pinned));
    expect(r.warnings.map((w) => w.code)).toEqual(['TALA_WORK_LIMIT', 'LAYOUT_PIN_IGNORED']);
    expect(r.warnings[0]!.message).toContain('500');
  });

  it('produces byte-identical fallback output and warnings across repeated renders', async () => {
    const first = await withBudget(500).render('d', TALA);
    const second = await withBudget(500).render('d', TALA);
    expect(second.svg).toBe(first.svg);
    expect(second.warnings).toEqual(first.warnings);
  });

  it('shares one budget across all seeds: a budget big enough for one seed aborts across three', async () => {
    // One seed of FLOW spends ~740k units; three seeds together spend ~2.26M units.
    // A 1.5M render-wide budget lets a single-seed render succeed while aborting the 3-seed render.
    const oneSeed = await withBudget(1_500_000).render(
      'd',
      withConfig('  layout: tala\n  tala:\n    seeds: [1]\n')
    );
    expect(oneSeed.warnings).toEqual([]);
    const threeSeeds = await withBudget(1_500_000).render('d', TALA);
    expect(threeSeeds.warnings).toEqual([
      {
        code: 'TALA_WORK_LIMIT',
        message:
          'TALA render work budget exceeds limit 1500000; using the built-in layered engine.',
      },
    ]);
    expect(threeSeeds.svg).toBe((await createMermaid().render('d', FLOW)).svg);
  });

  it('aborts a pathological graph under the 200/200 size cap at the default budget and falls back to layered', async () => {
    // D790's LCG generator: 150 nodes, 188 edges (under the 200-node / 200-edge size cap),
    // which without a render-wide work budget held synchronous render() for tens of seconds.
    let state = 1;
    const next = (): number => {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return state;
    };
    const edges: string[] = [];
    for (let i = 1; i < 150; i++) edges.push(`  N${next() % i} --> N${i}`);
    while (edges.length < 188) {
      const a = next() % 150;
      const b = next() % 150;
      if (a === b) continue;
      const [from, to] = a < b ? [a, b] : [b, a];
      edges.push(`  N${from} --> N${to}`);
    }
    const flow = ['flowchart TD', ...edges].join('\n');
    const source = withConfig('  layout: tala\n', flow);
    const r = await registered().render('d', source);
    expect(r.warnings).toEqual([
      {
        code: 'TALA_WORK_LIMIT',
        message: `TALA render work budget exceeds limit ${DEFAULT_RENDER_WORK_BUDGET}; using the built-in layered engine.`,
      },
    ]);
    const layered = await createMermaid().render('d', flow);
    expect(r.svg).toBe(layered.svg);
  }, 30_000);
});

describe('a pinned diagram that TALA cannot lay out (#1515)', () => {
  const PINNED = 'flowchart TD\n  A@{ x: 0, y: 0 }\n  B@{ x: 200, y: 0 }\n  A --> B\n';

  it('says that layered ignores the pins, after the reason for the fallback', async () => {
    const m = createMermaid();
    m.registerLayoutLoaders([
      { ...talaLayouts[0]!, loader: () => Promise.resolve(talaEngineWith({ workLimit: 3 })) },
    ]);
    const r = await m.render('d', withConfig('  layout: tala\n', PINNED));
    expect(r.warnings.map((w) => w.code)).toEqual(['TALA_WORK_LIMIT', 'LAYOUT_PIN_IGNORED']);
    expect(r.warnings[1]!.message).toBe('The layout that draws ignores pins.');
  });

  it('says nothing of pins when TALA places them', async () => {
    const r = await registered().render('d', withConfig('  layout: tala\n', PINNED));
    expect(r.warnings).toEqual([]);
  });

  it('says in plain words that pins more than 30,000 px apart are too far', async () => {
    const far = 'flowchart TD\n  A@{ x: 40000, y: 0 }\n  B@{ x: 0, y: 0 }\n  A --> B\n';
    const r = await registered().render('d', withConfig('  layout: tala\n', far));
    expect(r.warnings.map((w) => w.code)).toEqual(['TALA_FAILED', 'LAYOUT_PIN_IGNORED']);
    expect(r.warnings[0]!.message).toMatch(
      /^TALA draws nothing wider or taller than 30000 px, and this diagram came to \d+ by \d+; using the built-in layered engine\. Pins that are more than that apart do this\.$/
    );
  });
});

describe('a diagram past the size a render takes (D790, #1515)', () => {
  /** A chain of `n` nodes, the first of them pinned when `pin` is set. */
  const chain = (n: number, pin = ''): string =>
    [
      '---\nconfig:\n  layout: tala\n---',
      'flowchart TD',
      ...(pin === '' ? [] : [`  N0@{ ${pin} }`]),
      ...Array.from({ length: n - 1 }, (_, i) => `  N${i} --> N${i + 1}`),
    ].join('\n');

  it('is drawn by layered at once, with TALA_INPUT saying why', async () => {
    const source = chain(201);
    const r = await registered().render('d', source);
    expect(r.warnings).toEqual([
      {
        code: 'TALA_INPUT',
        message:
          'TALA cannot lay the diagram out: 201 nodes and groups are more than the 200 that layout "tala" takes (larger diagrams take TALA minutes); using the built-in layered engine.',
      },
    ]);
    const layered = await createMermaid().render(
      'd',
      source.replace('layout: tala', 'layout: layered')
    );
    expect(r.svg).toBe(layered.svg);
  });

  it('also says that its pins are ignored', async () => {
    const r = await registered().render('d', chain(201, 'x: 0, y: 0'));
    expect(r.warnings.map((w) => w.code)).toEqual(['TALA_INPUT', 'LAYOUT_PIN_IGNORED']);
  });
});

describe('a seed that fails (D786)', () => {
  const FAIL = 'using the built-in layered engine.';
  /** TALA's stages behind one that throws `error()` for the seeds in `failing`. */
  const withFailingSeeds = (
    failing: readonly number[],
    error: () => Error,
    ran: number[] = []
  ): ReturnType<typeof createMermaid> => {
    const stages: PipelineStage[] = [
      {
        name: 'Prescale',
        run: (pipeline) => {
          const seed = Number(pipeline.seed);
          ran.push(seed);
          if (failing.includes(seed)) throw error();
        },
      },
      ...DEFAULT_PIPELINE_STAGES,
    ];
    const m = createMermaid();
    m.registerLayoutLoaders([
      {
        name: 'tala',
        config: configFragment,
        extension: talaExtension,
        loader: () => Promise.resolve(talaEngineWith({ stages })),
      },
    ]);
    return m;
  };
  const panic = (): Error => new GoPanic('invalid argument to Intn');

  it('leaves a seed that panics out: the others decide, with no warning', async () => {
    const ran: number[] = [];
    const r = await withFailingSeeds([1], panic, ran).render('d', TALA);
    expect(r.warnings).toEqual([]);
    expect(ran.slice(0, 3)).toEqual([1, 2, 3]);
    expect(r.svg).not.toBe((await createMermaid().render('d', FLOW)).svg);
  });

  it('falls back to layered with TALA_FAILED when every seed panics', async () => {
    const ran: number[] = [];
    const r = await withFailingSeeds([1, 2, 3], panic, ran).render('d', TALA);
    expect(ran).toEqual([1, 2, 3]);
    expect(r.warnings).toEqual([
      {
        code: 'TALA_FAILED',
        message: `TALA could not lay the diagram out: invalid argument to Intn; ${FAIL}`,
      },
    ]);
    expect(r.svg).toBe((await createMermaid().render('d', FLOW)).svg);
  });

  it('does not fail the render on a mistake in the port: it stops, warns and draws with layered', async () => {
    const ran: number[] = [];
    const bug = (): Error => new TypeError('boom');
    const r = await withFailingSeeds([1], bug, ran).render('d', TALA);
    // The bug is not taken for a failed seed, so no other seed hides it.
    expect(ran).toEqual([1]);
    expect(r.warnings).toEqual([
      {
        code: 'TALA_FAILED',
        message: `TALA stopped on an internal error (TypeError: boom); ${FAIL}`,
      },
    ]);
    expect(r.svg).toBe((await createMermaid().render('d', FLOW)).svg);
  });

  it('does the same in renderSync', async () => {
    const m = withFailingSeeds([1, 2, 3], panic);
    await m.preload({ types: ['flowchart'], layouts: ['tala'] });
    const r = m.renderSync(TALA, { id: 'd' });
    expect(r.warnings.map((w) => w.code)).toEqual(['TALA_FAILED']);
  });
});
