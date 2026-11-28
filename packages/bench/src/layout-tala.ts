/**
 * The first numbers for `@mermaid-js/layout-tala` (#1466, spec "Gates"): its size, its speed
 * against `layered`, and the share of a layout the adapter's two passes take. They are
 * reported, not gated: #1480 sets the size cap and the speed ratio from the finished engine.
 *
 * Size is the package bundled alone, with core left out, as an application that already has
 * `mermaid` loads it: the entry (the loader, the config fragment, the extension), which loads
 * with the plugin, and the engine, which loads when a diagram names `layout: tala`.
 *
 * Times are ratios of CPU time, each side's best of several interleaved runs (`bestOfEach`).
 */
import { join } from 'node:path';
import type { Plugin } from 'esbuild';
import { layered } from '@mermaid-js/core/layout';
import type { LayoutContext, LayoutGraph } from '@mermaid-js/core/layout';
import talaLayouts from '@mermaid-js/layout-tala';
import { DEFAULT_SEEDS, layoutWithTala, toModel, toTala } from '@mermaid-js/layout-tala/adapter';
import { layout } from '@mermaid-js/layout-tala/engine';
import { newRunContext } from '@mermaid-js/layout-tala/layoutgraph';
import { createMermaid } from 'mermaid';
import { bundle, summarise } from './build.ts';
import { REPO_ROOT } from './code-size.ts';
import { loadFixtures } from './fixtures.ts';
import { bestOfEach } from './language.ts';

/** The package's entry, as a path esbuild resolves from the repo root. */
const ENTRY = join(REPO_ROOT, 'packages/layout-tala/src/index.ts');

/** Leaves core out of the bundle: the package has it as a peer. */
const externalCore: Plugin = {
  name: 'external-core',
  setup(build) {
    build.onResolve({ filter: /^@mermaid-js\/core(\/|$)/ }, (args) => ({
      path: args.path,
      external: true,
    }));
  },
};

export interface TalaSize {
  /** What loads with the plugin: the entry file. Raw and gzip bytes. */
  entry: { raw: number; gzip: number };
  /** What loads when a diagram names `layout: tala`: every other file. */
  engine: { raw: number; gzip: number };
  /** Source modules of other packages in the bundle. Empty: the package stands alone. */
  foreign: string[];
}

/** Bundles the package alone into `outdir` and sizes it. */
export async function measureTalaSize(outdir: string): Promise<TalaSize> {
  const built = await bundle({
    entry: ENTRY,
    outdir,
    bench: false,
    plugins: [externalCore],
    stableCore: false,
  });
  const entry = summarise(
    built.files.filter((f) => f.path === built.entryFile),
    'static'
  );
  const engine = summarise(
    built.files.filter((f) => f.path !== built.entryFile),
    'static'
  );
  const inputs = Object.values(built.graph).flatMap((node) => node.inputs);
  return {
    entry: { raw: entry.raw, gzip: entry.gzip },
    engine: { raw: engine.raw, gzip: engine.gzip },
    foreign: [...new Set(inputs.filter((input) => !input.startsWith('packages/layout-tala/src/')))],
  };
}

/** A `LayoutGraph` a corpus fixture hands its layout. */
export interface CorpusGraph {
  id: string;
  graph: LayoutGraph;
}

/**
 * The `LayoutGraph` of each flowchart of the bench fixtures (the corpus and the Pele set, up to
 * 500 nodes) that the default layout draws, taken through the public seam with `tala` as the
 * default layout.
 */
export async function talaCorpus(limit = Infinity): Promise<CorpusGraph[]> {
  const out: CorpusGraph[] = [];
  for (const fixture of loadFixtures()) {
    if (out.length >= limit) break;
    if (fixture.type !== 'flowchart') continue;
    const seen: LayoutGraph[] = [];
    const mermaid = createMermaid();
    mermaid.initialize({ layout: 'tala' });
    mermaid.registerLayoutLoaders(
      talaLayouts.map((entry) => ({
        ...entry,
        loader: async () => {
          const engine = await entry.loader();
          return (graph: LayoutGraph, ctx?: LayoutContext) => {
            seen.push(graph);
            return engine(graph, ctx);
          };
        },
      }))
    );
    try {
      await mermaid.render('d', fixture.source);
    } catch {
      // A fixture v13 does not draw is not part of this measurement.
      continue;
    }
    for (const [index, graph] of seen.entries()) out.push({ id: `${fixture.id}#${index}`, graph });
  }
  return out;
}

export interface TalaSpeed {
  /** Graphs measured. */
  graphs: number;
  /** CPU ms of one pass over the corpus with `layered`, best of `runs`. */
  layeredMs: number;
  /** As `layeredMs`, with TALA and its default seeds. */
  talaMs: number;
  /** `talaMs / layeredMs`. */
  ratio: number;
}

/** TALA against `layered` on `corpus`: each lays every graph out, `runs` times, interleaved. */
export function measureTalaSpeed(corpus: readonly CorpusGraph[], runs: number): TalaSpeed {
  const [layeredMs, talaMs] = bestOfEach(
    runs,
    () => corpus.forEach(({ graph }) => layered(graph)),
    () => corpus.forEach(({ graph }) => layoutWithTala(graph, DEFAULT_SEEDS))
  ) as [number, number];
  return { graphs: corpus.length, layeredMs, talaMs, ratio: talaMs / layeredMs };
}

export interface AdapterShare {
  /** The graph measured: the one with the most nodes, groups and edges. */
  id: string;
  size: number;
  /** CPU ms of the in pass and the out pass together, best of `runs`. */
  adapterMs: number;
  /** CPU ms of the whole layout: both passes and a run for each default seed. */
  totalMs: number;
  /** `adapterMs / totalMs`. */
  share: number;
}

const sizeOfGraph = (graph: LayoutGraph): number =>
  graph.nodes.length + graph.groups.length + graph.edges.length;

/** The share of a layout that the adapter's two passes take, on the largest graph of `corpus`. */
export function measureAdapterShare(corpus: readonly CorpusGraph[], runs: number): AdapterShare {
  const largest = corpus.reduce((a, b) => (sizeOfGraph(b.graph) > sizeOfGraph(a.graph) ? b : a));
  // A result for the out pass to read, laid out once.
  const input = toTala(largest.graph);
  const result = layout(newRunContext('bench'), input.graph, { seed: 1 });
  const [adapterMs, totalMs] = bestOfEach(
    runs,
    () => toModel(toTala(largest.graph), result),
    () => layoutWithTala(largest.graph, DEFAULT_SEEDS)
  ) as [number, number];
  return {
    id: largest.id,
    size: sizeOfGraph(largest.graph),
    adapterMs,
    totalMs,
    share: adapterMs / totalMs,
  };
}
