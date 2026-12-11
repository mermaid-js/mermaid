// cspell:ignore dynamorio drrun inscount insn
/**
 * Software instruction counting via DynamoRIO (`dr/inscount.c`, #1511, D856) when hardware PMU
 * counters (`perf`) are unavailable. Each renderer runs in one warmed Node process with
 * `--single-threaded --predictable --predictable-gc-schedule --expose-gc`, emitting
 * `__MERMAID_INSN__` markers around each measured window so the DynamoRIO client prints exact
 * 64-bit instruction snapshots on stderr. Because software instruction counts do not depend on
 * wall-clock speed, renderers run in parallel across CPU cores.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SITE_DIR } from './driver.ts';
import type { Fixture } from './fixtures.ts';
import type {
  InstructionDiagram,
  InstructionRenderer,
  InstructionRun,
  NamedDiagram,
} from './instruction-counts.ts';
import { stripMermaidOnlyConfig } from './normalize.ts';
import type { RendererId } from './report.ts';

export interface DynamoRioCounter {
  readonly kind: 'dynamorio';
  readonly drrun: string;
  readonly client: string;
}

/** V8 flags that make instruction counts deterministic under DynamoRIO's slowdown (D856). */
const DR_NODE_FLAGS = [
  '--single-threaded',
  '--predictable',
  '--predictable-gc-schedule',
  '--expose-gc',
] as const;

const MIN_PROBE_DELTA = 1_000_000;
const PROBE_SCRIPT =
  "const { writeSync } = require('node:fs');" +
  "writeSync(2, '__MERMAID_INSN__\\n');" +
  'let s = 0; for (let i = 0; i < 2e6; i++) s += i; if (s < 0) console.log(s);' +
  "writeSync(2, '__MERMAID_INSN__\\n');";

const DIR = join(SITE_DIR, 'instructions');
const BATCH_CHILD = join(DIR, 'render-batch.mjs');
const BATCH_MANIFEST = join(DIR, 'batch-manifest.json');

const BATCH_CHILD_SOURCE = `import { readFileSync, writeSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const [kind, entry, repeatsStr, manifestFile] = process.argv.slice(2);
const repeats = Number(repeatsStr);
const specs = JSON.parse(readFileSync(manifestFile, 'utf8'));
const mod = await import(pathToFileURL(entry).href);
const lifted = { maxTextSize: 10000000, maxEdges: 1000000 };
if (kind === 'v13' && typeof mod.initialize === 'function') mod.initialize(lifted);
const compare = { limit: lifted.maxTextSize, maxEdges: lifted.maxEdges, outputLimit: Number.MAX_SAFE_INTEGER };
const mark = () => writeSync(2, '__MERMAID_INSN__\\n');
for (let idx = 0; idx < specs.length; idx++) {
  const { file, warm, measured } = specs[idx];
  writeSync(2, '__MERMAID_INSN_BEGIN__=' + idx + '\\n');
  try {
    const src = readFileSync(file, 'utf8');
    const run = async (n, offset) => {
      for (let i = 0; i < n; i++) {
        const text = src + '\\n%% run ' + (offset + i) + '\\n';
        const r = kind === 'compare' ? mod.render(text, compare) : await mod.render('d' + (offset + i), text);
        if (!String(r.svg ?? r).includes('<svg')) throw new Error('no svg');
      }
    };
    await run(warm, 0);
    for (let k = 0; k < repeats; k++) {
      if (typeof globalThis.gc === 'function') globalThis.gc();
      mark();
      await run(measured, warm + k * measured);
      mark();
    }
  } catch (err) {
    const msg = String(err && err.message ? err.message : err).replace(/[\\r\\n]+/g, ' ');
    writeSync(2, '__MERMAID_INSN_ERR__=' + idx + ':' + msg + '\\n');
  }
}
`;

/**
 * Per-diagram (warm, measured) batch sizes tuned for ~45-60 s total wall time on 4 vCPUs (D856).
 * Under `--predictable`, A/A variation is ≤ 0.002%, and all five diagrams share one warmed Node
 * process per renderer, so fewer warm/measured passes keep the same 3-repeat precision.
 */
const DR_SIZES: Readonly<Record<string, { warm: number; measured: number }>> = {
  'compare/flowchart-7': { warm: 5, measured: 5 },
  'compare/flowchart-50': { warm: 3, measured: 4 },
  'compare/flowchart-500': { warm: 2, measured: 1 },
  'perf/medium3': { warm: 2, measured: 1 },
  'pr-check/12-should-render-a-flowchart-with-long-names-and-class-definitions': {
    warm: 3,
    measured: 4,
  },
};
const DEFAULT_DR_SIZE = { warm: 10, measured: 12 };

/** Extracts `__MERMAID_INSN__=<n>` instruction snapshots from stderr. */
export function parseMarkerCounts(stderr: string): number[] {
  const out: number[] = [];
  for (const line of stderr.split('\n')) {
    const m = /^__MERMAID_INSN__=(\d+)$/.exec(line.trim());
    if (m) out.push(Number(m[1]));
  }
  return out;
}

/** Computes per-repeat instruction deltas `(end - start) / measured` from marker pairs. */
export function markerDeltas(
  marks: readonly number[],
  measured: number,
  repeats: number,
  label?: string
): number[] {
  if (marks.length < repeats * 2) {
    const suffix = label ? ` for ${label}` : '';
    throw new Error(`expected ${repeats * 2} instruction markers${suffix}, got ${marks.length}`);
  }
  return Array.from({ length: repeats }, (_, k) => (marks[k * 2 + 1]! - marks[k * 2]!) / measured);
}

export interface ParsedBatchMarkers {
  marks: number[][];
  errors: Map<number, string>;
}

/** Splits a batch run's stderr markers by `__MERMAID_INSN_BEGIN__=<idx>` and captures per-diagram errors. */
export function parseBatchMarkers(stderr: string, diagramCount: number): ParsedBatchMarkers {
  const marks: number[][] = Array.from({ length: diagramCount }, () => []);
  const errors = new Map<number, string>();
  let current = -1;
  for (const raw of stderr.split('\n')) {
    const line = raw.trim();
    const begin = /^__MERMAID_INSN_BEGIN__=(\d+)$/.exec(line);
    if (begin) {
      current = Number(begin[1]);
      continue;
    }
    const err = /^__MERMAID_INSN_ERR__=(\d+):(.*)$/.exec(line);
    if (err) {
      errors.set(Number(err[1]), err[2] ?? 'render failed');
      continue;
    }
    const count = /^__MERMAID_INSN__=(\d+)$/.exec(line);
    if (count && current >= 0 && current < diagramCount) {
      marks[current]!.push(Number(count[1]));
    }
  }
  return { marks, errors };
}

/** A configured DynamoRIO runner + marker client that scales on a real Node workload, or undefined. */
export function findDynamoRio(): DynamoRioCounter | undefined {
  const drrun = process.env.BENCH_DRRUN;
  const client = process.env.BENCH_DR_CLIENT;
  if (!drrun || !client || !existsSync(drrun) || !existsSync(client)) return undefined;
  const r = spawnSync(
    drrun,
    ['-c', client, '--', process.execPath, ...DR_NODE_FLAGS, '-e', PROBE_SCRIPT],
    { encoding: 'utf8' }
  );
  if (r.error || r.status !== 0) return undefined;
  const marks = parseMarkerCounts(r.stderr);
  if (marks.length < 2 || marks[1]! - marks[0]! < MIN_PROBE_DELTA) return undefined;
  return { kind: 'dynamorio', drrun, client };
}

function runDynamoRioStderr(dr: DynamoRioCounter, args: readonly string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      dr.drrun,
      ['-c', dr.client, '--', process.execPath, ...DR_NODE_FLAGS, ...args],
      {
        stdio: ['ignore', 'ignore', 'pipe'],
      }
    );
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => reject(new Error(`drrun failed: ${err.message}`)));
    child.on('close', (code) => {
      if (code !== 0) {
        reject(
          new Error(
            `drrun exited ${String(code)}: ${stderr.trim().split('\n').slice(-12).join('\n')}`
          )
        );
        return;
      }
      resolve(stderr);
    });
  });
}

/** Runs `node` under DynamoRIO asynchronously and resolves with the emitted marker snapshots. */
export async function runDynamoRioMarkers(
  dr: DynamoRioCounter,
  args: readonly string[]
): Promise<number[]> {
  return parseMarkerCounts(await runDynamoRioStderr(dr, args));
}

export interface DynamoRioBatchOptions {
  dr: DynamoRioCounter;
  renderers: RendererId[];
  entries: ReadonlyMap<RendererId, string>;
  info: InstructionRenderer[];
  diagrams: { diagram: NamedDiagram; fixture: Fixture }[];
  repeats: number;
  log: (line: string) => void;
}

function recordError(info: InstructionRenderer[], renderer: RendererId, message: string): void {
  const known = info.find((x) => x.renderer === renderer);
  if (known && known.error === undefined) known.error = message;
}

function diagramCountsFor(
  batch: ParsedBatchMarkers | undefined,
  index: number,
  measured: number,
  repeats: number
): (number | null)[] {
  const marks = batch?.marks[index];
  if (!marks || batch.errors.has(index) || marks.length < repeats * 2) {
    return Array<number | null>(repeats).fill(null);
  }
  return markerDeltas(marks, measured, repeats);
}

/** Counts every diagram for every active renderer in parallel (one warmed process per renderer). */
export async function countInstructionsWithDynamoRio(
  o: DynamoRioBatchOptions
): Promise<InstructionRun> {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(BATCH_CHILD, BATCH_CHILD_SOURCE);
  const prepared = o.diagrams.map(({ diagram, fixture }) => {
    const file = join(DIR, diagram.id.replaceAll(/\W/g, '_') + '.mmd');
    writeFileSync(file, stripMermaidOnlyConfig(fixture.source).source);
    const size = DR_SIZES[diagram.id] ?? DEFAULT_DR_SIZE;
    return { diagram, file, ...size };
  });
  writeFileSync(
    BATCH_MANIFEST,
    JSON.stringify(prepared.map(({ file, warm, measured }) => ({ file, warm, measured })))
  );
  const active = o.renderers.filter((r) => o.entries.has(r));
  o.log(
    `Counting instructions with DynamoRIO for ${active.join(', ')} in parallel on ${prepared.length} diagrams, ${o.repeats} repeats`
  );
  const perRenderer = new Map<RendererId, ParsedBatchMarkers>();
  await Promise.all(
    active.map(async (r) => {
      const kind = r === 'compare' ? 'compare' : 'v13';
      try {
        const stderr = await runDynamoRioStderr(o.dr, [
          BATCH_CHILD,
          kind,
          o.entries.get(r)!,
          String(o.repeats),
          BATCH_MANIFEST,
        ]);
        const parsed = parseBatchMarkers(stderr, prepared.length);
        const firstErr = parsed.errors.values().next().value;
        if (firstErr !== undefined) recordError(o.info, r, firstErr);
        perRenderer.set(r, parsed);
      } catch (e) {
        recordError(o.info, r, (e as Error).message);
      }
    })
  );
  const diagrams: InstructionDiagram[] = prepared.map((p, i) => {
    const counts: Partial<Record<RendererId, (number | null)[]>> = {};
    for (const r of o.renderers) {
      counts[r] = diagramCountsFor(perRenderer.get(r), i, p.measured, o.repeats);
    }
    o.log(`  ${p.diagram.id}: ${p.measured} measured renders per count (DynamoRIO)`);
    return { ...p.diagram, measured: p.measured, counts };
  });
  return { repeats: o.repeats, counter: 'dynamorio', renderers: o.info, diagrams };
}
