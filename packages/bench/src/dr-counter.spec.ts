// cspell:ignore dynamorio drrun inscount insn
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  countInstructionsWithDynamoRio,
  findDynamoRio,
  markerDeltas,
  parseBatchMarkers,
  parseMarkerCounts,
  runDynamoRioMarkers,
} from './dr-counter.ts';

describe('parseMarkerCounts', () => {
  it('extracts __MERMAID_INSN__ marker counts and ignores unrelated stderr lines', () => {
    const stderr = [
      '123,unrelated child output',
      '__MERMAID_INSN__',
      '__MERMAID_INSN__=100000000',
      'warning: something else',
      '__MERMAID_INSN__=350000000',
    ].join('\n');
    expect(parseMarkerCounts(stderr)).toEqual([100_000_000, 350_000_000]);
  });

  it('returns an empty array when no markers are present', () => {
    expect(parseMarkerCounts('plain stderr\n')).toEqual([]);
  });
});

describe('markerDeltas', () => {
  it('computes per-repeat instructions per measured render from marker pairs', () => {
    expect(markerDeltas([100, 300, 350, 750], 10, 2)).toEqual([20, 40]);
  });

  it('throws when fewer than repeats * 2 markers were emitted', () => {
    expect(() => markerDeltas([100, 300, 350], 10, 2)).toThrow(/expected 4.*got 3/);
  });
});

describe('parseBatchMarkers', () => {
  it('groups markers by diagram and isolates per-diagram errors', () => {
    const stderr = [
      '__MERMAID_INSN_BEGIN__=0',
      '__MERMAID_INSN__=1000',
      '__MERMAID_INSN__=3000',
      '__MERMAID_INSN__=3500',
      '__MERMAID_INSN__=5500',
      '__MERMAID_INSN_BEGIN__=1',
      '__MERMAID_INSN__=6000',
      '__MERMAID_INSN_ERR__=1:no svg',
      '__MERMAID_INSN_BEGIN__=2',
      '__MERMAID_INSN__=7000',
      '__MERMAID_INSN__=9000',
      '__MERMAID_INSN__=9100',
      '__MERMAID_INSN__=11100',
    ].join('\n');
    const parsed = parseBatchMarkers(stderr, 3);
    expect(parsed.marks).toEqual([[1000, 3000, 3500, 5500], [6000], [7000, 9000, 9100, 11100]]);
    expect(parsed.errors.get(1)).toBe('no svg');
    expect(parsed.errors.size).toBe(1);
  });
});

describe('findDynamoRio and runDynamoRioMarkers', () => {
  const dirs: string[] = [];
  const origDrrun = process.env.BENCH_DRRUN;
  const origClient = process.env.BENCH_DR_CLIENT;

  const makeFakeDr = (script: string): { drrun: string; client: string } => {
    const dir = mkdtempSync(join(tmpdir(), 'bench-dr-test-'));
    dirs.push(dir);
    const drrun = join(dir, 'drrun');
    const client = join(dir, 'libbench_inscount.so');
    writeFileSync(drrun, `#!/bin/sh\n${script}\n`);
    chmodSync(drrun, 0o755);
    writeFileSync(client, '');
    return { drrun, client };
  };

  afterEach(() => {
    if (origDrrun === undefined) delete process.env.BENCH_DRRUN;
    else process.env.BENCH_DRRUN = origDrrun;
    if (origClient === undefined) delete process.env.BENCH_DR_CLIENT;
    else process.env.BENCH_DR_CLIENT = origClient;
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('returns undefined when BENCH_DRRUN or BENCH_DR_CLIENT is missing', () => {
    delete process.env.BENCH_DRRUN;
    delete process.env.BENCH_DR_CLIENT;
    expect(findDynamoRio()).toBeUndefined();
  });

  it('rejects a drrun binary whose marker counts stay flat', () => {
    const { drrun, client } = makeFakeDr(
      'echo "__MERMAID_INSN__=100" >&2\necho "__MERMAID_INSN__=100" >&2'
    );
    process.env.BENCH_DRRUN = drrun;
    process.env.BENCH_DR_CLIENT = client;
    expect(findDynamoRio()).toBeUndefined();
  });

  it('rejects a drrun binary that exits non-zero', () => {
    const { drrun, client } = makeFakeDr('exit 1');
    process.env.BENCH_DRRUN = drrun;
    process.env.BENCH_DR_CLIENT = client;
    expect(findDynamoRio()).toBeUndefined();
  });

  it('accepts a drrun binary whose marker counts scale across the probe loop', () => {
    const { drrun, client } = makeFakeDr(
      'echo "__MERMAID_INSN__=50000000" >&2\necho "__MERMAID_INSN__=250000000" >&2'
    );
    process.env.BENCH_DRRUN = drrun;
    process.env.BENCH_DR_CLIENT = client;
    expect(findDynamoRio()).toEqual({ kind: 'dynamorio', drrun, client });
  });

  it('runs a child via runDynamoRioMarkers and returns parsed marker counts', async () => {
    const { drrun, client } = makeFakeDr(
      'echo "__MERMAID_INSN__=10" >&2\necho "__MERMAID_INSN__=25" >&2'
    );
    const counts = await runDynamoRioMarkers({ kind: 'dynamorio', drrun, client }, ['-e', '']);
    expect(counts).toEqual([10, 25]);
  });

  it('rejects from runDynamoRioMarkers when the child exits non-zero', async () => {
    const { drrun, client } = makeFakeDr('echo "boom" >&2; exit 2');
    await expect(
      runDynamoRioMarkers({ kind: 'dynamorio', drrun, client }, ['-e', ''])
    ).rejects.toThrow(/boom/);
  });

  it('isolates a failing diagram in countInstructionsWithDynamoRio without wiping others', async () => {
    const { drrun, client } = makeFakeDr(
      [
        'echo "__MERMAID_INSN_BEGIN__=0" >&2',
        'echo "__MERMAID_INSN__=100" >&2',
        'echo "__MERMAID_INSN__=340" >&2',
        'echo "__MERMAID_INSN__=400" >&2',
        'echo "__MERMAID_INSN__=640" >&2',
        'echo "__MERMAID_INSN_BEGIN__=1" >&2',
        'echo "__MERMAID_INSN_ERR__=1:render threw" >&2',
      ].join('\n')
    );
    const info: { renderer: 'v13'; version: string; error?: string }[] = [
      { renderer: 'v13', version: 'test' },
    ];
    const run = await countInstructionsWithDynamoRio({
      dr: { kind: 'dynamorio', drrun, client },
      renderers: ['v13'],
      entries: new Map([['v13', '/tmp/fake-entry.mjs']]),
      info,
      diagrams: [
        {
          diagram: { id: 'custom/ok', label: 'OK' },
          fixture: {
            id: 'custom/ok',
            set: 'corpus',
            type: 'flowchart',
            group: 'custom',
            tier: 'tiny',
            features: [],
            bytes: 15,
            source: 'graph TD; A-->B',
          },
        },
        {
          diagram: { id: 'custom/bad', label: 'Bad' },
          fixture: {
            id: 'custom/bad',
            set: 'corpus',
            type: 'flowchart',
            group: 'custom',
            tier: 'tiny',
            features: [],
            bytes: 15,
            source: 'graph TD; A-->B',
          },
        },
      ],
      repeats: 2,
      log: () => {},
    });
    expect(run.diagrams[0]?.counts.v13).toEqual([20, 20]);
    expect(run.diagrams[1]?.counts.v13).toEqual([null, null]);
    expect(info[0]?.error).toBe('render threw');
  });
});
