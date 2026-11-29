/**
 * The speed of `layout: tala` in CPU instructions (#1480, D787): TALA against `layered` on the
 * TALA corpus, and the share of a layout the adapter's two passes take on its largest graph.
 * Counted as the render counts are (`instruction-counts.ts`): a fresh `node --single-threaded`
 * process runs W warm-up passes, another W + M, and the difference over M is one warm pass.
 * Counts need Linux `perf`; CI's Bench gates job has it. They are steady where the wall clock
 * of a shared machine is not, so the gate is a ratio of counts taken in one run (D787).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { build } from 'esbuild';
import { SITE_DIR } from './driver.ts';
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
  perf: string;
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

/** Instructions of one warm pass of `mode` over the graphs in `file`, `measured` passes counted. */
function perPass(
  perf: string,
  mode: string,
  file: string,
  measured: number,
  log?: (line: string) => void
): number {
  const warm = 1;
  const run = (passes: number): number =>
    nodeInstructions(perf, [BUNDLE, mode, file, String(passes)]);
  const [long, short] = [run(warm + measured), run(warm)];
  log?.(`  ${mode}: ${short} instructions for ${warm} pass, ${long} for ${warm + measured}`);
  // Flat counts: the counters do not see the child's work. Say what perf does count here.
  if (log && long === short) for (const line of probePerf(perf)) log(`    perf probe: ${line}`);
  return (long - short) / measured;
}

/** Counts TALA, `layered` and the adapter, `repeats` times each, interleaved. */
export async function countTalaInstructions(o: TalaInstructionOptions): Promise<TalaInstructions> {
  mkdirSync(DIR, { recursive: true });
  await bundleEntry();
  const all = join(DIR, 'corpus.json');
  writeFileSync(all, JSON.stringify(o.corpus.map((c) => c.graph)));
  const largest = o.corpus.reduce((a, b) => (sizeOfGraph(b.graph) > sizeOfGraph(a.graph) ? b : a));
  const one = join(DIR, 'largest.json');
  writeFileSync(one, JSON.stringify([largest.graph]));
  o.log(`Counting TALA instructions on ${o.corpus.length} graphs, ${o.repeats} repeats`);
  const counts: Record<'layered' | 'tala' | 'adapter' | 'whole', number[]> = {
    layered: [],
    tala: [],
    adapter: [],
    whole: [],
  };
  for (let k = 0; k < o.repeats; k++) {
    // `layered` is fast: more passes keep its count clear of a process's own noise.
    const log = k === 0 ? o.log : undefined;
    counts.layered.push(perPass(o.perf, 'layered', all, 20, log));
    counts.tala.push(perPass(o.perf, 'tala', all, 1, log));
    counts.adapter.push(perPass(o.perf, 'adapter', one, 20, log));
    counts.whole.push(perPass(o.perf, 'whole', one, 1, log));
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
