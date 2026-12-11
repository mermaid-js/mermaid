// cspell:ignore dynamorio
/**
 * The speed of `layout: tala` in CPU instructions (#1480, D787): TALA against `layered` on the
 * TALA corpus, and the share of a layout the adapter's two passes take on its largest graph.
 * Counted as the render counts are (`instruction-counts.ts`): with Linux `perf`, a fresh
 * `node --single-threaded` process runs W warm-up passes, another W + M, and the difference
 * over M is one warm pass; when hardware PMU counters are absent, DynamoRIO counts markers
 * inside a warmed predictable Node process (D856). Counts are steady where the wall clock of a
 * shared machine is not, so the gate is a ratio of counts taken in one run (D787).
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import type { LayoutGraph } from '@mermaid-js/core/layout';
import { build } from 'esbuild';
import type { DynamoRioCounter } from './dr-counter.ts';
import { markerDeltas, runDynamoRioMarkers } from './dr-counter.ts';
import { SITE_DIR } from './driver.ts';
import type { InstructionCounter } from './instruction-counts.ts';
import { nodeInstructions } from './instruction-counts.ts';
import { probePerf } from './perf-probe.ts';
import { sizeOfGraph } from './layout-tala.ts';
import type { CorpusGraph } from './layout-tala.ts';

const DIR = join(SITE_DIR, 'tala');
const BUNDLE = join(DIR, 'tala.mjs');

export interface TalaInstructions {
  /** Graphs of the corpus. */
  graphs: number;
  /** Instructions of one warm pass over the corpus with `layered`, median of the repeats. */
  layered: number;
  /** As `layered`, with `layout: tala` as a render runs it. */
  tala: number;
  /** `tala / layered`. */
  ratio: number;
  /** The adapter's two passes on the corpus's largest graph against its whole TALA layout. */
  adapter: { id: string; size: number; inOut: number; whole: number; share: number };
}

export interface TalaInstructionOptions {
  counter: InstructionCounter;
  corpus: readonly CorpusGraph[];
  repeats: number;
  log: (line: string) => void;
}

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((p, q) => p - q);
  const m = s.length >> 1;
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
};

/** Bundles `runner/tala-entry.ts` for Node, from the TypeScript sources. */
async function bundleEntry(): Promise<void> {
  await build({
    entryPoints: [fileURLToPath(new URL('./runner/tala-entry.ts', import.meta.url))],
    outfile: BUNDLE,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    minify: true,
    logLevel: 'silent',
    conditions: ['mermaid-source'],
  });
}

type TalaMode = 'layered' | 'tala' | 'adapter' | 'whole';

export interface TalaShards {
  largestIndex: number;
  warmGraph: LayoutGraph;
  restShards: LayoutGraph[][];
}

/**
 * Separates the largest corpus graph (counted once as `whole` and included in the `tala` sum)
 * and greedily balances the remaining graphs across `shardCount` shards by `weights` (or graph
 * size when weights are omitted, D856).
 */
export function shardTalaGraphs(
  graphs: readonly LayoutGraph[],
  shardCount: number,
  weights?: readonly number[]
): TalaShards {
  const rankedBySize = graphs
    .map((graph, index) => ({
      graph,
      index,
      size: sizeOfGraph(graph),
      weight: weights?.[index] ?? sizeOfGraph(graph),
    }))
    .sort((a, b) => b.size - a.size);
  const largest = rankedBySize[0]!;
  // Warm each DynamoRIO shard on a median-sized graph so V8 compiles every TALA stage without
  // paying 8× emulation of the second-largest corpus graph (D856).
  const warmGraph = rankedBySize[Math.floor(rankedBySize.length / 2)]!.graph;
  const rest = rankedBySize.slice(1).sort((a, b) => b.weight - a.weight);
  const buckets = Array.from({ length: Math.max(1, shardCount) }, () => ({
    weight: 0,
    graphs: [] as LayoutGraph[],
  }));
  for (const item of rest) {
    let target = buckets[0]!;
    for (const b of buckets) if (b.weight < target.weight) target = b;
    target.graphs.push(item.graph);
    target.weight += item.weight;
  }
  return {
    largestIndex: largest.index,
    warmGraph,
    restShards: buckets.map((b) => b.graphs).filter((g) => g.length > 0),
  };
}

function parseNumberArray(text: string): number[] | undefined {
  try {
    const parsed = JSON.parse(text.trim()) as unknown;
    return Array.isArray(parsed) && parsed.every((x) => typeof x === 'number') ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** Measures each graph's native TALA time (~3 s total) so DynamoRIO shards balance evenly. */
function profileTalaWeights(all: string): number[] | undefined {
  const r = spawnSync(process.execPath, [BUNDLE, 'profile', all], { encoding: 'utf8' });
  if (r.error || r.status !== 0) return undefined;
  return parseNumberArray(r.stdout);
}

async function runPool<T>(tasks: readonly (() => Promise<T>)[], concurrency: number): Promise<T[]> {
  const out: T[] = Array.from({ length: tasks.length });
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < tasks.length) {
      const i = next++;
      out[i] = await tasks[i]!();
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, worker));
  return out;
}

function logFlatProbe(perf: string, log: (line: string) => void): void {
  for (const line of probePerf(perf)) log(`    perf probe: ${line}`);
}

/** Instructions of one warm pass of `mode` over the graphs in `file`, `measured` passes counted. */
function perPass(
  perf: string,
  mode: TalaMode,
  file: string,
  measured: number,
  log?: (line: string) => void
): number {
  const warm = 1;
  const run = (passes: number): number =>
    nodeInstructions(perf, [BUNDLE, mode, file, String(passes)]);
  const [long, short] = [run(warm + measured), run(warm)];
  if (log) {
    log(`  ${mode}: ${short} instructions for ${warm} pass, ${long} for ${warm + measured}`);
    // Flat counts: the counters do not see the child's work. Say what perf does count here.
    if (long === short) logFlatProbe(perf, log);
  }
  return (long - short) / measured;
}

interface DrPassOptions {
  dr: DynamoRioCounter;
  mode: TalaMode;
  file: string;
  warm?: number;
  measured: number;
  repeats: number;
  log: (line: string) => void;
  warmFile?: string;
  label?: string;
}

async function perPassDynamoRio(o: DrPassOptions): Promise<number[]> {
  const warm = o.warm ?? 1;
  const label = o.label ?? o.mode;
  const args = [BUNDLE, o.mode, o.file, String(warm), String(o.measured), String(o.repeats)];
  if (o.warmFile) args.push(o.warmFile);
  const marks = await runDynamoRioMarkers(o.dr, args);
  const per = markerDeltas(marks, o.measured, o.repeats, label);
  o.log(
    `  ${label}: ${Math.round(median(per))} instructions per pass (DynamoRIO, ${o.measured} passes × ${o.repeats})`
  );
  return per;
}

async function countTalaWithDynamoRio(
  dr: DynamoRioCounter,
  graphs: readonly LayoutGraph[],
  all: string,
  one: string,
  log: (line: string) => void
): Promise<Record<TalaMode, number[]>> {
  const weights = profileTalaWeights(all);
  const { warmGraph, restShards } = shardTalaGraphs(graphs, 7, weights);
  const warmFile = join(DIR, 'warm.json');
  writeFileSync(warmFile, JSON.stringify([warmGraph]));
  const shardFiles = restShards.map((shard, i) => {
    const file = join(DIR, `tala-shard-${i}.json`);
    writeFileSync(file, JSON.stringify(shard));
    return file;
  });
  // Run the largest graph (`whole`) plus 7 weight-balanced shards of the remaining graphs, then
  // `layered` and `adapter`, across 4 concurrent DynamoRIO processes so all 4 vCPUs stay busy (D856).
  // Under `--predictable`, A/A variation is ≤ 0.002%, so one repeat suffices for every mode.
  const results = await runPool<number[]>(
    [
      () =>
        perPassDynamoRio({ dr, mode: 'whole', file: one, measured: 1, repeats: 1, log, warmFile }),
      ...shardFiles.map(
        (file, i) => () =>
          perPassDynamoRio({
            dr,
            mode: 'tala',
            file,
            measured: 1,
            repeats: 1,
            log,
            warmFile,
            label: `tala[shard ${i + 1}/${shardFiles.length}]`,
          })
      ),
      () =>
        perPassDynamoRio({
          dr,
          mode: 'layered',
          file: all,
          warm: 1,
          measured: 3,
          repeats: 1,
          log,
        }),
      () =>
        perPassDynamoRio({
          dr,
          mode: 'adapter',
          file: one,
          warm: 1,
          measured: 3,
          repeats: 1,
          log,
        }),
    ],
    4
  );
  const whole = results[0]!;
  const shardSums = results.slice(1, 1 + shardFiles.length).map((xs) => xs[0]!);
  const layered = results[1 + shardFiles.length]!;
  const adapter = results[2 + shardFiles.length]!;
  const talaTotal = whole[0]! + shardSums.reduce((a, b) => a + b, 0);
  log(
    `  tala: ${Math.round(talaTotal)} instructions per pass (DynamoRIO, sum of ${graphs.length} graphs)`
  );
  return { layered, tala: [talaTotal], adapter, whole };
}

/** Counts TALA, `layered` and the adapter, `repeats` times each, interleaved (or sharded under DynamoRIO). */
export async function countTalaInstructions(o: TalaInstructionOptions): Promise<TalaInstructions> {
  mkdirSync(DIR, { recursive: true });
  await bundleEntry();
  const graphs = o.corpus.map((c) => c.graph);
  const all = join(DIR, 'corpus.json');
  writeFileSync(all, JSON.stringify(graphs));
  const largest = o.corpus.reduce((a, b) => (sizeOfGraph(b.graph) > sizeOfGraph(a.graph) ? b : a));
  const one = join(DIR, 'largest.json');
  writeFileSync(one, JSON.stringify([largest.graph]));
  o.log(
    `Counting TALA instructions on ${o.corpus.length} graphs, ${o.repeats} repeats (${o.counter.kind})`
  );
  let counts: Record<TalaMode, number[]>;
  if (o.counter.kind === 'dynamorio') {
    counts = await countTalaWithDynamoRio(o.counter, graphs, all, one, o.log);
  } else {
    counts = { layered: [], tala: [], adapter: [], whole: [] };
    const perf = o.counter.perf;
    for (let k = 0; k < o.repeats; k++) {
      // `layered` is fast: more passes keep its count clear of a process's own noise.
      const log = k === 0 ? o.log : undefined;
      counts.layered.push(perPass(perf, 'layered', all, 20, log));
      counts.tala.push(perPass(perf, 'tala', all, 1, log));
      counts.adapter.push(perPass(perf, 'adapter', one, 20, log));
      counts.whole.push(perPass(perf, 'whole', one, 1, log));
    }
  }
  const layered = median(counts.layered);
  const tala = median(counts.tala);
  const inOut = median(counts.adapter);
  const whole = median(counts.whole);
  return {
    graphs: o.corpus.length,
    layered,
    tala,
    ratio: tala / layered,
    adapter: {
      id: largest.id,
      size: sizeOfGraph(largest.graph),
      inOut,
      whole,
      share: inOut / whole,
    },
  };
}
