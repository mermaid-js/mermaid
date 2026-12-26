import { describe, expect, it } from 'vitest';
import { Overlays, snapshot } from './config-snapshot.ts';

describe('nested integrator options', () => {
  it('keeps initialized values for undefined fields and merges the other fields', () => {
    const site = snapshot({ output: { cssVariables: false }, limits: { maxEdges: 2 } });
    const overlays = new Overlays();
    const extra = {
      output: { cssVariables: undefined, dataAst: true },
      limits: { maxEdges: undefined, maxNodes: 5 },
    };
    const merged = overlays.get(site, extra);
    expect(merged.options).toEqual({
      output: { cssVariables: false, dataAst: true },
      limits: { maxEdges: 2, maxNodes: 5 },
    });
    expect(merged.limits).toMatchObject({ maxEdges: 2, maxNodes: 5 });
    expect(overlays.get(site, { ...extra, output: { ...extra.output } })).toBe(merged);
  });

  it('does not reuse an unlimited overlay for an undefined limit', () => {
    const site = snapshot({ limits: { maxEdges: 2 } });
    const overlays = new Overlays();
    expect(overlays.get(site, { limits: { maxEdges: Infinity } }).limits.maxEdges).toBe(Infinity);
    expect(overlays.get(site, { limits: { maxEdges: undefined } }).limits.maxEdges).toBe(2);
  });

  it.each([[undefined], [null], [[]], ['invalid']])(
    'ignores %j in place of an option group',
    (value) => {
      const site = snapshot({ output: { cssVariables: false }, limits: { maxEdges: 2 } });
      const extra = { output: value, limits: value } as never;
      expect(new Overlays().get(site, extra).options).toStrictEqual(site.options);
    }
  );

  it('freezes its own copies and leaves the caller’s objects mutable', () => {
    const output = { cssVariables: false };
    const limits = { maxEdges: 2 };
    const site = snapshot({ output, limits });
    output.cssVariables = true;
    limits.maxEdges = 4;
    const merged = new Overlays().get(site, { output: { dataAst: true }, limits: { maxNodes: 5 } });
    expect(merged.options.output).toEqual({ cssVariables: false, dataAst: true });
    expect(merged.limits.maxEdges).toBe(2);
    for (const { options } of [site, merged]) {
      expect(Object.isFrozen(options.output)).toBe(true);
      expect(Object.isFrozen(options.limits)).toBe(true);
    }
  });
});
