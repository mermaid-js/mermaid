/**
 * The TALA goldens (#1464): the files that `tools/tala-oracle` wrote are all there, unchanged
 * since the oracle hashed them, and readable. No TypeScript port exists yet, so this checks the
 * goldens only. See README.md beside this spec.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const GENERATED = join(import.meta.dirname, 'generated');

/** TALA's own cases at d2 `411e9ce52`, per family (`internal/testdata`). */
const FAMILY_SIZES = { layout: 34, ovg: 10, regression: 18 } as const;

/** The pipeline of `internal/engine/pipeline.go`, in order. */
const STAGES = [
  'Prescale',
  'PreprocessSequences',
  'Preprocess',
  'PreprocessTrees',
  'PreprocessHierarchies',
  'PreprocessClusters',
  'PreprocessHubs',
  'NodePlacement',
  'SwapStuff',
  'Transpose',
  'AlignAxes',
  'GapNormalization',
  'AlignAxes',
  'OptimizeClusters',
  'AlignAxes',
  'BalanceSymmetry',
  'Equidistance',
  'AlignAxes',
  'BinPack',
  'CleanupStuff',
  'Rescale',
  'EdgeRouting',
  'Crosshatch',
  'Dejitter',
  'EdgeRouting',
  'SimplifyEdgeRoutes',
  'SwapEdgePorts',
  'StraightEdgesFallback',
  'BalanceEdgeSegments',
  'FixClusterEdgeBranching',
  'TraceEdgesToShapeBorder',
  'ReorderDuplicates',
  'BinPack',
  'PlaceLabels',
  'NudgeEdgeChannels',
  'ShortcutEdgeRoutes',
  'Normalize',
];

interface ManifestFile {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
}

interface Manifest {
  readonly d2Commit: string;
  readonly go: string;
  readonly platform: string;
  readonly stageCases: readonly string[];
  readonly files: readonly ManifestFile[];
}

interface SeedScore {
  readonly seed: string;
  readonly penalty: number;
  readonly area: number;
  readonly outputSha256: string;
  readonly error?: string;
}

interface CaseRecord {
  readonly family: keyof typeof FAMILY_SIZES;
  readonly name: string;
  readonly seed: string;
  readonly input: string;
  readonly output: string;
  readonly seeds: readonly SeedScore[];
}

interface GraphNode {
  readonly id: number | bigint;
  readonly topLeft: { readonly x: number; readonly y: number } | null;
}

interface Graph {
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly unknown[];
}

interface Stage {
  readonly index: number;
  readonly name: string;
  readonly graph: Graph | null;
}

/**
 * JSON.parse that keeps integers beyond 2^53 exact, as bigint: TALA's entity ids are 64-bit.
 * It reads the number's source text, which Node 21 and later pass to the reviver.
 */
function parseLossless(text: string): unknown {
  return JSON.parse(text, (_key: string, value: unknown, context?: { source?: string }) =>
    typeof value === 'number' &&
    !Number.isSafeInteger(value) &&
    /^-?\d+$/.test(context?.source ?? '')
      ? BigInt(context?.source ?? '0')
      : value
  );
}

const read = (path: string): string => readFileSync(join(GENERATED, path), 'utf8');
const readJson = (path: string): unknown => parseLossless(read(path));

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? walk(join(dir, entry.name))
      : [relative(GENERATED, join(dir, entry.name)).split(sep).join('/')]
  );
}

const manifest = readJson('manifest.json') as Manifest;
const cases = (readJson('cases.json') as { cases: readonly CaseRecord[] }).cases;

describe('TALA goldens: manifest', () => {
  it('pins d2 411e9ce52, Go 1.27.4 and the js/wasm path', () => {
    expect(manifest.d2Commit.startsWith('411e9ce52')).toBe(true);
    expect(manifest.go).toBe('go1.27.4');
    expect(manifest.platform).toBe('js/wasm');
  });

  it('lists exactly the files on disk', () => {
    const listed = manifest.files.map((file) => file.path);
    const onDisk = walk(GENERATED).filter((path) => path !== 'manifest.json');
    expect(onDisk.sort()).toEqual([...listed].sort());
  });

  it.each(manifest.files.map((file) => [file.path, file] as const))(
    '%s is unchanged',
    (path, file) => {
      const data = readFileSync(join(GENERATED, path));
      expect(data.length).toBe(file.bytes);
      expect(createHash('sha256').update(data).digest('hex')).toBe(file.sha256);
    }
  );
});

describe('TALA goldens: final layouts', () => {
  it('has every layout, ovg and regression case', () => {
    for (const [family, size] of Object.entries(FAMILY_SIZES))
      expect(
        cases.filter((c) => c.family === family),
        family
      ).toHaveLength(size);
  });

  it.each(cases.map((c) => [`${c.family}/${c.name}`, c] as const))('%s', (_id, c) => {
    const input = readJson(c.input) as Graph;
    const output = readJson(c.output) as Graph;
    const placed = new Map(output.nodes.map((node) => [node.id, node.topLeft]));
    for (const node of input.nodes) {
      const topLeft = placed.get(node.id);
      expect(topLeft, `node ${node.id}`).toBeTruthy();
      expect(Number.isFinite(topLeft?.x) && Number.isFinite(topLeft?.y)).toBe(true);
    }
    expect(c.seeds.map((s) => s.seed)).toEqual(['1', '2', '3']);
    for (const score of c.seeds) expect(score.error ?? score.outputSha256).toMatch(/\S/);
  });
});

describe('TALA goldens: stage snapshots', () => {
  it.each(manifest.stageCases.map((id) => [id] as const))('%s', (id) => {
    const name = id.split('/')[1] ?? '';
    const document = readJson(`stages/${name}.json`) as { stages: readonly Stage[] };
    expect(document.stages.map((s) => s.name)).toEqual(['Input', ...STAGES]);
    expect(document.stages.map((s) => s.index)).toEqual([-1, ...STAGES.map((_s, i) => i)]);
    const last = [...document.stages].reverse().find((s) => s.graph !== null)?.graph;
    expect(last).toEqual(readJson(`${id}.output.json`) as Graph);
  });
});

describe('TALA goldens: test vectors', () => {
  const HEX = /^[\da-f]{16}$/;

  it('cover Hypot, Pow, Atan2, Sin and Cos as IEEE bits', () => {
    const math = readJson('vectors/math.json') as {
      functions: readonly { name: string; arity: number; cases: readonly string[][] }[];
    };
    const names = math.functions.map((f) => f.name);
    expect(names).toEqual(expect.arrayContaining(['Hypot', 'Pow', 'Atan2', 'Sin', 'Cos']));
    for (const f of math.functions)
      for (const row of f.cases) {
        expect(row).toHaveLength(f.arity + 1);
        for (const value of row) expect(value).toMatch(HEX);
      }
  });

  it('cover math/rand v1: Int63, Intn, Int31n, Float64, Perm and Shuffle', () => {
    const rand = readJson('vectors/rand.json') as {
      streams: readonly { op: string; values: unknown[] }[];
    };
    const ops = new Set(rand.streams.map((s) => s.op));
    for (const op of ['Int63', 'Intn', 'Int31n', 'Float64', 'Perm', 'Shuffle'])
      expect(ops.has(op), op).toBe(true);
    const long = rand.streams.filter((s) => s.op === 'Int63' && s.values.length > 1214);
    expect(long.length).toBeGreaterThan(0);
  });
});
