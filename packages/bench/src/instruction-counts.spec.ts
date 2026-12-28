// cspell:ignore dynamorio drrun insn
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { InstructionDiagram } from './instruction-counts.ts';
import {
  countChange,
  findInstructionCounter,
  findPerf,
  medianCount,
} from './instruction-counts.ts';

const diagram = (counts: InstructionDiagram['counts']): InstructionDiagram => ({
  id: 'd',
  label: 'd',
  measured: 10,
  counts,
});

describe('instruction count statistics', () => {
  it('takes the median of the repeats that counted', () => {
    expect(medianCount(diagram({ v13: [3, null, 1, 2] }), 'v13')).toBe(2);
    expect(medianCount(diagram({ v13: [null] }), 'v13')).toBeNull();
    expect(medianCount(diagram({}), 'v13-base')).toBeNull();
  });

  it('pairs repeats: the change is the median of per-repeat ratios, with their range', () => {
    const d = diagram({ v13: [110, 102, 105], 'v13-base': [100, 100, 100] });
    const c = countChange(d, 'v13', 'v13-base')!;
    expect(c.change).toBeCloseTo(0.05, 6);
    expect(c.low).toBeCloseTo(0.02, 6);
    expect(c.high).toBeCloseTo(0.1, 6);
  });

  it('skips repeats either side missed, and gives null when none pair', () => {
    expect(
      countChange(diagram({ v13: [101, null], 'v13-base': [100, 100] }), 'v13', 'v13-base')!.change
    ).toBeCloseTo(0.01, 6);
    expect(countChange(diagram({ v13: [null], 'v13-base': [100] }), 'v13', 'v13-base')).toBeNull();
  });
});

describe('findPerf', () => {
  const dirs: string[] = [];
  const originalBenchPerf = process.env.BENCH_PERF;

  const makeFakePerf = (script: string): string => {
    const dir = mkdtempSync(join(tmpdir(), 'bench-perf-test-'));
    dirs.push(dir);
    const bin = join(dir, 'perf');
    writeFileSync(bin, `#!/bin/sh\n${script}\n`);
    chmodSync(bin, 0o755);
    return bin;
  };

  afterEach(() => {
    if (originalBenchPerf === undefined) delete process.env.BENCH_PERF;
    else process.env.BENCH_PERF = originalBenchPerf;
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('rejects a perf binary whose counters stay flat regardless of workload (#1511)', () => {
    // Reproduces the broken Blacksmith AMD host: perf exits 0 and prints a fixed number
    // (37 for /bin/true, 65 for any Node process) without counting user-space instructions.
    process.env.BENCH_PERF = makeFakePerf('echo "65,,instructions:u,1000,100.00,," >&2');
    expect(findPerf()).toBeUndefined();
  });

  it('rejects a perf binary that reports <not supported>', () => {
    process.env.BENCH_PERF = makeFakePerf('echo "<not supported>,,instructions:u,0,100.00,," >&2');
    expect(findPerf()).toBeUndefined();
  });

  it('rejects a perf binary that exits non-zero', () => {
    process.env.BENCH_PERF = makeFakePerf('exit 1');
    expect(findPerf()).toBeUndefined();
  });

  it('rejects a perf path that does not exist', () => {
    process.env.BENCH_PERF = join(tmpdir(), 'bench-perf-does-not-exist');
    expect(findPerf()).toBeUndefined();
  });

  it('accepts a perf binary whose user-space instruction counts scale with workload', () => {
    // Counts more instructions for a non-empty Node script than an empty one (like real hardware PMU).
    const bin = makeFakePerf(
      'last=""; for a in "$@"; do last="$a"; done; if [ -n "$last" ]; then echo "250000000,,instructions:u,10000000,100.00,," >&2; else echo "50000000,,instructions:u,2000000,100.00,," >&2; fi'
    );
    process.env.BENCH_PERF = bin;
    expect(findPerf()).toBe(bin);
  });
});

describe('findInstructionCounter', () => {
  const dirs: string[] = [];
  const origPerf = process.env.BENCH_PERF;
  const origDrrun = process.env.BENCH_DRRUN;
  const origClient = process.env.BENCH_DR_CLIENT;

  const makeExe = (name: string, script: string): { dir: string; path: string } => {
    const dir = mkdtempSync(join(tmpdir(), 'bench-counter-test-'));
    dirs.push(dir);
    const path = join(dir, name);
    writeFileSync(path, `#!/bin/sh\n${script}\n`);
    chmodSync(path, 0o755);
    return { dir, path };
  };

  afterEach(() => {
    if (origPerf === undefined) delete process.env.BENCH_PERF;
    else process.env.BENCH_PERF = origPerf;
    if (origDrrun === undefined) delete process.env.BENCH_DRRUN;
    else process.env.BENCH_DRRUN = origDrrun;
    if (origClient === undefined) delete process.env.BENCH_DR_CLIENT;
    else process.env.BENCH_DR_CLIENT = origClient;
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('prefers hardware perf over DynamoRIO when perf scales', () => {
    const perf = makeExe(
      'perf',
      'last=""; for a in "$@"; do last="$a"; done; if [ -n "$last" ]; then echo "250000000,,instructions:u,10000000,100.00,," >&2; else echo "50000000,,instructions:u,2000000,100.00,," >&2; fi'
    );
    const dr = makeExe(
      'drrun',
      'echo "__MERMAID_INSN__=50000000" >&2\necho "__MERMAID_INSN__=250000000" >&2'
    );
    const client = join(dr.dir, 'client.so');
    writeFileSync(client, '');
    process.env.BENCH_PERF = perf.path;
    process.env.BENCH_DRRUN = dr.path;
    process.env.BENCH_DR_CLIENT = client;
    expect(findInstructionCounter()).toEqual({ kind: 'perf', perf: perf.path });
  });

  it('falls back to DynamoRIO when perf counters are flat (#1511)', () => {
    const perf = makeExe('perf', 'echo "65,,instructions:u,1000,100.00,," >&2');
    const dr = makeExe(
      'drrun',
      'echo "__MERMAID_INSN__=50000000" >&2\necho "__MERMAID_INSN__=250000000" >&2'
    );
    const client = join(dr.dir, 'client.so');
    writeFileSync(client, '');
    process.env.BENCH_PERF = perf.path;
    process.env.BENCH_DRRUN = dr.path;
    process.env.BENCH_DR_CLIENT = client;
    expect(findInstructionCounter()).toEqual({ kind: 'dynamorio', drrun: dr.path, client });
  });
});
