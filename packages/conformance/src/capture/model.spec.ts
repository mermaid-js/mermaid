import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { pieFixtureAdapter } from '../fixtures/pie-plugin.ts';
import { runParity } from '../runner.ts';
import { captureItems } from './capture.ts';
import { formatCapture } from './format.ts';
import type { CaptureLine } from './format.ts';
import { literalOracle, pieV12Db } from './literal-oracle.ts';
import { joinCaptures, loadCapture } from './reader.ts';

/**
 * `runParity` over a capture (#1611): v12's verdict and model come from the capture's `parse`
 * and `model` fields, so a model the capture holds otherwise than v13 makes it is a `model`
 * divergence, as it was against a live v12. Loads no v12: the capture is written here from
 * v12 12.2.0's answers as literals.
 */
const dir = mkdtempSync(join(tmpdir(), 'captured-model-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const basic = { id: 'pie/basic', source: 'pie\n"a" : 1\n"b" : 2' };
const broken = { id: 'pie/broken', source: 'pie\n"a" 1' };
const oracle = literalOracle({
  [basic.source]: {
    diagramType: 'pie',
    db: pieV12Db('', false, [
      ['a', 1],
      ['b', 2],
    ]),
  },
  [broken.source]: { error: 'Parse error on line 2' },
});

async function writeCapture(type: string, change?: (lines: CaptureLine[]) => void) {
  const lines = await captureItems([basic, broken], oracle, { adapters: [pieFixtureAdapter] });
  change?.(lines);
  writeFileSync(join(dir, `${type}.jsonl`), formatCapture(lines));
  return loadCapture(type, { dir });
}

const run = (captures: Parameters<typeof runParity>[0]['captures']) =>
  runParity({ adapters: [pieFixtureAdapter], corpus: [basic, broken], captures });

describe('runParity over the capture', () => {
  it('agrees where the captured verdict and model are v13s', async () => {
    const report = await run(await writeCapture('agree'));
    expect(report.results.map((r) => [r.id, r.status, r.oracleAccepted])).toEqual([
      ['pie/basic', 'agree', true],
      ['pie/broken', 'agree', false],
    ]);
  });

  it('reports a hand-made mismatch in a captured model as a model divergence', async () => {
    const capture = await writeCapture('changed', ([line]) => {
      const models = line!.model as Record<string, { model: { sections: unknown[] } }>;
      models['pie-fixture']!.model.sections = [
        ['a', 1],
        ['b', 3],
      ];
    });
    const report = await run(capture);
    expect(report.unlisted.map((d) => [d.id, d.kind, d.detail])).toEqual([
      ['pie/basic', 'model', 'sections[1][1]'],
    ]);
  });

  it('reports a captured verdict v13 does not share', async () => {
    const capture = await writeCapture('verdict', (lines) => {
      lines[1]!.parse = { accepted: true, diagramType: 'pie' };
      lines[1]!.model = { 'pie-fixture': { model: { title: '', showData: false, sections: [] } } };
    });
    const report = await run(capture);
    expect(report.unlisted.map((d) => [d.id, d.kind])).toEqual([['pie/broken', 'reject']]);
  });

  it("fails, naming the command, where the capture has no model by the run's adapter", async () => {
    const capture = await writeCapture('no-model', ([line]) => {
      line!.model = {};
    });
    await expect(run(capture)).rejects.toThrow(/no model by adapter "pie-fixture".*capture:v12/);
  });

  it('reads items from several captures by id and source', async () => {
    const one = await writeCapture('one', (lines) => {
      lines.splice(1, 1);
    });
    const two = await writeCapture('two', (lines) => {
      lines.splice(0, 1);
    });
    const report = await run(joinCaptures([one, two]));
    expect(report.results.map((r) => r.status)).toEqual(['agree', 'agree']);
    await expect(run(one)).rejects.toThrow(/no line for "pie\/broken"/);
  });
});
