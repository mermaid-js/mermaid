import { describe, expect, it } from 'vitest';
import { someString } from '../index.ts';
import { HookRunner } from './extensions.ts';
import type { RenderContext } from './types.ts';

describe('someString', () => {
  const model = {
    title: 'a',
    nodes: [{ label: 'b' }, { label: 'c' }],
    byId: new Map<unknown, unknown>([['d', { text: 'e' }]]),
    classes: new Set(['f']),
    size: 3,
    none: null,
  };

  it('visits every string of objects, arrays, Map keys and values, and Sets', () => {
    const met: string[] = [];
    expect(someString(model, (s) => (met.push(s), false))).toBe(false);
    expect([...met].sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });

  it('stops at the first string the test accepts', () => {
    const met: string[] = [];
    expect(someString(['x', 'y', 'z'], (s) => (met.push(s), s === 'y'))).toBe(true);
    expect(met).toEqual(['z', 'y']);
  });

  it('visits a shared or cyclic object once', () => {
    const shared = { text: 's' };
    const cyclic: Record<string, unknown> = { a: shared, b: shared };
    cyclic.self = cyclic;
    const met: string[] = [];
    expect(someString(cyclic, (s) => (met.push(s), false))).toBe(false);
    expect(met).toEqual(['s']);
  });

  it('takes a string itself, and finds none in other values', () => {
    expect(someString('hit', (s) => s === 'hit')).toBe(true);
    expect(someString(undefined, () => true)).toBe(false);
    expect(someString(42, () => true)).toBe(false);
  });
});

describe('HookRunner.start', () => {
  it('reads the outline drawer as registered when outline() first runs', () => {
    const hooks = new HookRunner();
    hooks.register({ id: 'o', outline: { active: () => true, draw: () => false } });
    const run = hooks.start({} as RenderContext, 'd');
    hooks.register({ id: 'o' });
    expect(() => run.outline()).toThrow('Extension "o" failed in outline');
  });

  it('gives afterMount its state without reading the render context', () => {
    let reads = 0;
    const ctx = {
      get idPrefix() {
        reads++;
        return 'x';
      },
    } as unknown as RenderContext;
    const hooks = new HookRunner<object, object>();
    hooks.register({ id: 'm', afterMount: () => undefined });
    hooks.start(ctx, 'd').afterMount({}, {});
    expect(reads).toBe(0);
  });

  it('guards inline providers and checks returned inline boxes', () => {
    const hooks = new HookRunner();
    expect(() => hooks.register({ id: 'bad', inline: [{} as never] })).toThrow(
      /needs open and close strings or a pattern/
    );
    expect(() =>
      hooks.register({ id: 'bad2', inline: [{ open: '$', close: '', box: () => null } as never] })
    ).toThrow(/needs open and close strings or a pattern/);

    const okBox = {
      width: 10,
      height: 8,
      baseline: -1,
      node: { tag: 'g' as const, attrs: {}, children: ['x'] },
    };
    hooks.register({
      id: 'good',
      inline: [
        {
          open: '$$',
          close: '$$',
          box: (src) => {
            if (src === 'undef') return undefined;
            if (src === 'neg') return { ...okBox, width: -1 };
            if (src === 'nan') return { ...okBox, baseline: Number.NaN };
            if (src === 'badtag') return { ...okBox, node: { tag: 'script' as never } };
            return okBox;
          },
        },
        { pattern: /@x/g, box: () => okBox },
      ],
    });
    const [pair, regex] = hooks.inline();
    const req = {} as never;
    expect(pair!.box('ok', req)).toEqual(okBox);
    expect(pair!.box('undef', req)).toBeUndefined();
    expect(regex!.box('@x', req)).toEqual(okBox);
    expect(() => pair!.box('neg', req)).toThrow(/Extension "good" failed in inline/);
    expect(() => pair!.box('nan', req)).toThrow(/Extension "good" failed in inline/);
    expect(() => pair!.box('badtag', req)).toThrow(/Extension "good" failed in inline/);
    expect(() => hooks.inline()[0]!.box('ok', req)).not.toThrow();
  });

  it('validates postLayout return values across kind, diagram, and units', () => {
    const base = { kind: 'graph', diagram: 'flow', units: 'px', layout: {} as never } as const;
    const okHooks = new HookRunner();
    okHooks.register({ id: 'pl-ok', postLayout: (l) => ({ ...l }) });
    expect(okHooks.start({} as RenderContext, 'flow').postLayout(base)).toEqual(base);

    for (const [id, result, msg] of [
      ['pl-null', null, /must return the kind/],
      ['pl-kind', { ...base, kind: 'other' }, /must return the kind/],
      ['pl-diag', { ...base, diagram: 'other' }, /must not change the diagram id/],
      ['pl-units', { ...base, units: 'cells' }, /must not change the units/],
    ] as const) {
      const hooks = new HookRunner();
      hooks.register({ id, postLayout: () => result as never });
      expect(() => hooks.start({} as RenderContext, 'flow').postLayout(base)).toThrow(msg);
    }
  });
});
