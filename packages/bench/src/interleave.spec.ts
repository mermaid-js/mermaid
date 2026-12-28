import { describe, expect, it } from 'vitest';
import type { Fixture } from './fixtures.ts';
import type { Session } from './interleave.ts';
import { interleave, reportOnly, rotation, runAll } from './interleave.ts';
import type { DiagramResult, RendererId, RendererRun } from './report.ts';
import { emptyStages } from './report.ts';

const fixture = (id: string): Fixture => ({
  id,
  set: 'corpus',
  type: 'flowchart',
  group: 'g',
  tier: 'tiny',
  features: [],
  bytes: 10,
  source: 'graph TD\nA-->B',
});

const emptyRun = (renderer: RendererId, status: RendererRun['status'] = 'ready'): RendererRun => ({
  renderer,
  version: '0',
  status,
  readyAtMs: null,
  initMs: null,
  size: null,
  results: [],
});

/** A fake renderer that records the global order in which fixtures were measured on it. */
function fakeSession(renderer: RendererId, calls: string[], closed: string[]): Session {
  return {
    renderer,
    run: emptyRun(renderer),
    measure: (f): Promise<DiagramResult> => {
      calls.push(`${f.id}:${renderer}`);
      return Promise.resolve({
        id: f.id,
        set: f.set,
        status: 'ok',
        firstMs: 1,
        warmMs: 1,
        p95Ms: 1,
        batch: 1,
        samples: 1,
        stages: emptyStages(),
      });
    },
    close: () => {
      closed.push(renderer);
      return Promise.resolve();
    },
  };
}

describe('rotation', () => {
  it('starts each fixture on the next renderer', () => {
    expect(rotation(['a', 'b', 'c'], 0)).toEqual(['a', 'b', 'c']);
    expect(rotation(['a', 'b', 'c'], 1)).toEqual(['b', 'c', 'a']);
    expect(rotation(['a', 'b', 'c'], 5)).toEqual(['c', 'a', 'b']);
    expect(rotation([], 3)).toEqual([]);
  });
});

describe('interleave', () => {
  it('measures each fixture on every renderer before the next fixture, rotating the order', async () => {
    const calls: string[] = [];
    const closed: string[] = [];
    const sessions = (['v13', 'v13-base', 'v13-stages'] as const).map((r) =>
      fakeSession(r, calls, closed)
    );
    const runs = await interleave(sessions, ['x', 'y', 'z'].map(fixture), () => {}, 'test');
    expect(calls).toEqual([
      'x:v13',
      'x:v13-base',
      'x:v13-stages',
      'y:v13-base',
      'y:v13-stages',
      'y:v13',
      'z:v13-stages',
      'z:v13',
      'z:v13-base',
    ]);
    // Each run keeps its results in fixture order, and runs keep renderer order.
    expect(runs.map((r) => r.renderer)).toEqual(['v13', 'v13-base', 'v13-stages']);
    for (const r of runs) expect(r.results.map((x) => x.id)).toEqual(['x', 'y', 'z']);
    expect(closed.sort()).toEqual(['v13', 'v13-base', 'v13-stages']);
  });

  it('closes every session when a measurement throws', async () => {
    const closed: string[] = [];
    const good = fakeSession('v13', [], closed);
    const bad: Session = {
      ...fakeSession('v13-stages', [], closed),
      measure: () => Promise.reject(new Error('page crashed')),
    };
    await expect(interleave([good, bad], [fixture('x')], () => {}, 'test')).rejects.toThrow(
      'page crashed'
    );
    expect(closed.sort()).toEqual(['v13', 'v13-stages']);
  });
});

describe('runAll', () => {
  it('keeps renderers that could not start in place, and runs the others alternating', async () => {
    const calls: string[] = [];
    const runs = await runAll(
      ['v13', 'v13-base', 'v13-stages'],
      (r) => Promise.resolve(r === 'v13-base' ? emptyRun(r, 'missing') : fakeSession(r, calls, [])),
      ['x', 'y'].map(fixture),
      () => {},
      'test'
    );
    expect(runs.map((r) => `${r.renderer}:${r.status}`)).toEqual([
      'v13:ready',
      'v13-base:missing',
      'v13-stages:ready',
    ]);
    expect(calls).toEqual(['x:v13', 'x:v13-stages', 'y:v13-stages', 'y:v13']);
  });
});

describe('reportOnly', () => {
  const fixtures = ['x', 'y'].map(fixture);
  const run = (base: () => Promise<Session | RendererRun>) =>
    runAll(
      ['v13', 'v13-base'],
      (r) =>
        r === 'v13-base'
          ? reportOnly(r, base, fixtures, () => {})
          : Promise.resolve(fakeSession(r, [], [])),
      fixtures,
      () => {},
      'test'
    );

  it('reports a renderer whose page does not open, and still measures the others', async () => {
    const [v13, base] = await run(() => Promise.reject(new Error('goto failed\ncall log')));
    expect(v13!.results.map((r) => r.status)).toEqual(['ok', 'ok']);
    expect(base).toMatchObject({ status: 'init-error', error: 'goto failed' });
    expect(base!.results.map((r) => `${r.id}:${r.status}`)).toEqual(['x:error', 'y:error']);
  });

  it('reports a renderer that fails while measuring or closing', async () => {
    const [v13, base] = await run(() =>
      Promise.resolve({
        ...fakeSession('v13-base', [], []),
        measure: () => Promise.reject(new Error('could not reopen')),
        close: () => Promise.reject(new Error('already closed')),
      })
    );
    expect(v13!.results.map((r) => r.status)).toEqual(['ok', 'ok']);
    expect(base!.results.map((r) => r.error)).toEqual(['could not reopen', 'could not reopen']);
  });
});
