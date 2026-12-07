/**
 * Pie `highlightSlice: hover` interaction (D811, #1201, R-PLUG-9, ADR-15): binds `pointerenter`
 * and `pointerleave` on `.pieCircle.highlightedOnHover` slices of a pie chart's own root `<svg>`,
 * applies `scale(1.05)` and `opacity: 1` on hover, restores resting styles on leave or teardown,
 * and suppresses `PIE_HOVER_IGNORED` while keeping the SVG inert and byte-identical.
 */
import { describe, expect, it } from 'vitest';
import { assertInert } from '@mermaid-js/core/svg';
import { createMermaid } from 'mermaid';
import { interactions } from './index.ts';
import { FakeDoc, mounted, parseInto, type FakeEl } from './testing/fake-dom.ts';

const HOVER_PIE = [
  '---',
  'config:',
  '  pie:',
  '    highlightSlice: hover',
  '---',
  'pie title Portfolio Holdings',
  '  "Stock": 60',
  '  "Bond": 30',
  '  "Cash": 10',
].join('\n');

const PLAIN_PIE = 'pie\n  "Stock": 60\n  "Bond": 30\n  "Cash": 10\n';

const NAMED_PIE = [
  '---',
  'config:',
  '  pie:',
  '    highlightSlice: Stock',
  '---',
  'pie',
  '  "Stock": 60',
  '  "Bond": 40',
].join('\n');

/** Every `.pieCircle` `<path>` inside `root`, in document order. */
function pieSlices(root: FakeEl): FakeEl[] {
  return root
    .all()
    .filter(
      (e) =>
        e.tagName === 'path' && (e.getAttribute('class') ?? '').split(/\s+/).includes('pieCircle')
    );
}

describe('pie hover highlight interaction (D811, #1201)', () => {
  it('without the plugin, emits PIE_HOVER_IGNORED, has no <style>, and omits bindFunctions', async () => {
    const m = createMermaid();
    const result = await m.render('p', HOVER_PIE);
    expect(result.warnings.map((w) => w.code)).toContain('PIE_HOVER_IGNORED');
    expect(result.svg).not.toContain('<style');
    expect(result.bindFunctions).toBeUndefined();
  });

  it('with the plugin, suppresses PIE_HOVER_IGNORED and keeps SVG byte-identical and inert', async () => {
    const plain = createMermaid();
    plain.initialize({ deterministic: true });
    const withPlugin = createMermaid();
    withPlugin.initialize({ deterministic: true });
    await withPlugin.registerExternalDiagrams([interactions]);

    const a = await plain.render('p', HOVER_PIE);
    const b = await withPlugin.render('p', HOVER_PIE);
    expect(b.warnings.map((w) => w.code)).not.toContain('PIE_HOVER_IGNORED');
    expect(b.svg).toBe(a.svg);
    expect(b.svg).not.toContain('<style');
    assertInert(b.svg);
    expect(b.bindFunctions).toBeTypeOf('function');
  });

  it('applies scale(1.05) and opacity 1 on pointerenter and restores resting style on pointerleave', async () => {
    const m = createMermaid();
    await m.registerExternalDiagrams([interactions]);
    const result = await m.render('p', HOVER_PIE);
    const dom = mounted(result.svg);
    result.bindFunctions!(dom.el);

    const slices = pieSlices(dom.root);
    expect(slices).toHaveLength(3);
    const [stock, bond] = slices;

    // Resting state has no inline hover override.
    expect(stock!.style.transform).toBeUndefined();
    expect(stock!.style.opacity).toBeUndefined();

    // Pointer enter highlights only the hovered slice.
    stock!.dispatch('pointerenter');
    expect(stock!.style.transform).toBe('scale(1.05)');
    expect(stock!.style.opacity).toBe('1');
    expect(bond!.style.transform).toBeUndefined();
    expect(bond!.style.opacity).toBeUndefined();

    // A repeated pointerenter while hovered does not lose resting values.
    stock!.dispatch('pointerenter');
    stock!.dispatch('pointerleave');
    expect(stock!.style.transform).toBe('');
    expect(stock!.style.opacity).toBe('');
  });

  it('preserves pre-existing inline transform and opacity across hover and leave', async () => {
    const m = createMermaid();
    await m.registerExternalDiagrams([interactions]);
    const result = await m.render('p', HOVER_PIE);
    const dom = mounted(result.svg);
    const slice = pieSlices(dom.root)[0]!;
    slice.style.transform = 'rotate(10deg)';
    slice.style.opacity = '0.5';

    result.bindFunctions!(dom.el);
    slice.dispatch('pointerenter');
    expect(slice.style.transform).toBe('scale(1.05)');
    expect(slice.style.opacity).toBe('1');

    slice.dispatch('pointerleave');
    expect(slice.style.transform).toBe('rotate(10deg)');
    expect(slice.style.opacity).toBe('0.5');
  });

  it('binds idempotently when bindFunctions is called repeatedly or re-rendered identically', async () => {
    const m = createMermaid();
    await m.registerExternalDiagrams([interactions]);
    const first = await m.render('p', HOVER_PIE);
    const second = await m.render('p', HOVER_PIE);
    const dom = mounted(first.svg);

    first.bindFunctions!(dom.el);
    first.bindFunctions!(dom.el);
    second.bindFunctions!(dom.el);

    const slice = pieSlices(dom.root)[0]!;
    expect(slice.listeners.get('pointerenter')?.size).toBe(1);
    expect(slice.listeners.get('pointerleave')?.size).toBe(1);

    slice.dispatch('pointerenter');
    expect(slice.style.transform).toBe('scale(1.05)');
    expect(slice.style.opacity).toBe('1');
    slice.dispatch('pointerleave');
    expect(slice.style.transform).toBe('');
    expect(slice.style.opacity).toBe('');
  });

  it('restores an actively hovered slice and removes listeners on teardown', async () => {
    const m = createMermaid();
    await m.registerExternalDiagrams([interactions]);
    const hoverRender = await m.render('p', HOVER_PIE);
    const plainRender = await m.render('p', PLAIN_PIE);
    const dom = mounted(hoverRender.svg);

    hoverRender.bindFunctions!(dom.el);
    const slice = pieSlices(dom.root)[0]!;
    slice.dispatch('pointerenter');
    expect(slice.style.transform).toBe('scale(1.05)');
    expect(slice.style.opacity).toBe('1');

    // Re-binding the same root <svg> with hover disabled tears down the previous hover scope.
    plainRender.bindFunctions!(dom.el);
    expect(slice.style.transform).toBe('');
    expect(slice.style.opacity).toBe('');
    expect(slice.listeners.get('pointerenter')?.size ?? 0).toBe(0);
    expect(slice.listeners.get('pointerleave')?.size ?? 0).toBe(0);

    // Subsequent pointerenter does nothing after teardown.
    slice.dispatch('pointerenter');
    expect(slice.style.transform).toBe('');
    expect(slice.style.opacity).toBe('');
  });

  it('does not bind hover listeners for plain pie or named highlightSlice', async () => {
    const m = createMermaid();
    await m.registerExternalDiagrams([interactions]);
    for (const src of [PLAIN_PIE, NAMED_PIE]) {
      const result = await m.render('p', src);
      const dom = mounted(result.svg);
      result.bindFunctions!(dom.el);
      for (const slice of pieSlices(dom.root)) {
        expect(slice.listeners.get('pointerenter')?.size ?? 0).toBe(0);
        expect(slice.listeners.get('pointerleave')?.size ?? 0).toBe(0);
      }
    }
  });

  it('scopes hover binding to each pie root svg when multiple pies share a container', async () => {
    const m = createMermaid();
    await m.registerExternalDiagrams([interactions]);
    const hoverRes = await m.render('p1', HOVER_PIE);
    const otherRes = await m.render('p2', 'pie\n  "Dogs": 70\n  "Cats": 30\n');

    const doc = new FakeDoc();
    const container = doc.createElement('div');
    parseInto(container, hoverRes.svg);
    parseInto(container, otherRes.svg);
    const el = container as unknown as Element;

    hoverRes.bindFunctions!(el);
    otherRes.bindFunctions!(el);

    const svgs = container.children.filter((c) => c.tagName === 'svg');
    expect(svgs).toHaveLength(2);
    const hoverSlices = pieSlices(svgs[0]!);
    const otherSlices = pieSlices(svgs[1]!);

    hoverSlices[0]!.dispatch('pointerenter');
    expect(hoverSlices[0]!.style.transform).toBe('scale(1.05)');
    expect(hoverSlices[0]!.style.opacity).toBe('1');
    for (const s of otherSlices) {
      expect(s.listeners.get('pointerenter')?.size ?? 0).toBe(0);
    }
  });

  it('scopes hover strictly to own root svg and excludes nested embedded svgs (ADR-15)', async () => {
    const m = createMermaid();
    await m.registerExternalDiagrams([interactions]);
    const outerRes = await m.render('outer', HOVER_PIE);
    const innerRes = await m.render('inner', HOVER_PIE);

    // Mount outer pie and nest inner pie's <svg> inside outer's <svg>.
    const dom = mounted(outerRes.svg);
    const outerSvg = dom.root.children.find((c) => c.tagName === 'svg')!;
    parseInto(outerSvg, innerRes.svg);
    const nestedSvg = outerSvg.children.find((c) => c.tagName === 'svg')!;

    // Binding only the outer render must NOT bind slices inside the nested <svg>.
    outerRes.bindFunctions!(outerSvg as unknown as Element);

    const outerSlices = outerSvg.children.flatMap((c) => (c === nestedSvg ? [] : pieSlices(c)));
    const nestedSlices = pieSlices(nestedSvg);
    expect(outerSlices).toHaveLength(3);
    expect(nestedSlices).toHaveLength(3);

    outerSlices[0]!.dispatch('pointerenter');
    expect(outerSlices[0]!.style.transform).toBe('scale(1.05)');
    expect(outerSlices[0]!.style.opacity).toBe('1');

    // Nested slices must still have no listeners from outer binding.
    nestedSlices[0]!.dispatch('pointerenter');
    expect(nestedSlices[0]!.style.transform).toBeUndefined();
    expect(nestedSlices[0]!.listeners.get('pointerenter')?.size ?? 0).toBe(0);

    // Binding the nested <svg> directly binds only its own slices.
    innerRes.bindFunctions!(nestedSvg as unknown as Element);
    nestedSlices[0]!.dispatch('pointerenter');
    expect(nestedSlices[0]!.style.transform).toBe('scale(1.05)');
    expect(nestedSlices[0]!.style.opacity).toBe('1');
  });

  it('binds hover on a pie embedded inside a flowchart mermaid block (ADR-15)', async () => {
    const embedded = [
      'flowchart LR',
      '  A --> share',
      '  mermaid share["Share"] {',
      '    %%{init: {"pie": {"highlightSlice": "hover"}}}%%',
      '    pie',
      '      "Docs": 60',
      '      "Demo": 40',
      '  }',
    ].join('\n');

    const m = createMermaid();
    await m.registerExternalDiagrams([interactions]);
    const result = await m.render('flow', embedded);
    expect(result.warnings.map((w) => w.code)).not.toContain('PIE_HOVER_IGNORED');
    expect(result.bindFunctions).toBeTypeOf('function');

    const dom = mounted(result.svg);
    result.bindFunctions!(dom.el);

    const slices = pieSlices(dom.root);
    expect(slices).toHaveLength(2);
    slices[0]!.dispatch('pointerenter');
    expect(slices[0]!.style.transform).toBe('scale(1.05)');
    expect(slices[0]!.style.opacity).toBe('1');
    slices[0]!.dispatch('pointerleave');
    expect(slices[0]!.style.transform).toBe('');
    expect(slices[0]!.style.opacity).toBe('');
  });
});
