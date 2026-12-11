/**
 * Lazy loader for `@mermaid-js/plugin-hand-drawn` (mermaid-js/mermaid-v13#1712, D910).
 */
import { describe, expect, it, vi } from 'vitest';
import { createMermaid, NotLoadedError } from 'mermaid';
import { handDrawn } from './index.ts';
import { handDrawnLoader } from './loader.ts';

const PLAIN = 'flowchart LR\n  A[Start] --> B(End)\n';
const HAND_DRAWN = '---\nconfig:\n  look: handDrawn\n---\nflowchart LR\n  A[Start] --> B(End)\n';

function spiedLoader() {
  const spy = vi.fn(() => handDrawnLoader.load());
  return { loader: { ...handDrawnLoader, load: spy }, spy };
}

describe('@mermaid-js/plugin-hand-drawn/loader (D910)', () => {
  it('does not load the body for plain flowcharts and loads on first hand-drawn render', async () => {
    const plain = await createMermaid().render('x', PLAIN);
    const eager = createMermaid();
    await eager.registerExternalDiagrams([handDrawn]);
    const eagerHand = await eager.render('x', HAND_DRAWN);

    const { loader, spy } = spiedLoader();
    const m = createMermaid();
    await m.registerExternalDiagrams([loader]);
    expect(spy).not.toHaveBeenCalled();

    // Plain flowchart: body stays unloaded and SVG is byte-identical to plain mermaid.
    const rPlain = await m.render('x', PLAIN);
    expect(spy).not.toHaveBeenCalled();
    expect(rPlain.svg).toBe(plain.svg);
    expect(rPlain.warnings).toEqual(plain.warnings);

    // Diagram with `look: handDrawn`: loads body once and equals eager output byte-for-byte.
    const rHand = await m.render('x', HAND_DRAWN);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(rHand.svg).toBe(eagerHand.svg);
    expect(rHand.warnings).toEqual(eagerHand.warnings);

    // Plain flowchart after loading: still byte-identical to plain mermaid.
    const rPlainAfter = await m.render('x', PLAIN);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(rPlainAfter.svg).toBe(plain.svg);
    expect(rPlainAfter.warnings).toEqual(plain.warnings);
  });

  it('matches eager output and warnings for ASCII with handDrawn: true', async () => {
    const eager = createMermaid();
    await eager.registerExternalDiagrams([handDrawn]);
    const eagerAscii = await eager.render('x', HAND_DRAWN, { format: 'ascii' });

    const { loader, spy } = spiedLoader();
    const m = createMermaid();
    await m.registerExternalDiagrams([loader]);

    // Plain ASCII does not load the body.
    await m.render('x', PLAIN, { format: 'ascii' });
    expect(spy).not.toHaveBeenCalled();

    // Hand-drawn ASCII loads and emits identical text and ASCII_DROPPED warning.
    const rAscii = await m.render('x', HAND_DRAWN, { format: 'ascii' });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(rAscii.text).toBe(eagerAscii.text);
    expect(rAscii.warnings).toEqual(eagerAscii.warnings);
  });

  it('throws NOT_LOADED on renderSync until prepare() or preload() loads it', async () => {
    const eager = createMermaid();
    await eager.registerExternalDiagrams([handDrawn]);
    const eagerHand = await eager.render('x', HAND_DRAWN);

    const { loader, spy } = spiedLoader();
    const m = createMermaid();
    await m.registerExternalDiagrams([loader]);
    await m.preload({ types: ['flowchart'] });

    // Plain flowchart renders synchronously without loading hand-drawn.
    expect(() => m.renderSync(PLAIN, { id: 'x' })).not.toThrow();
    expect(spy).not.toHaveBeenCalled();

    // Hand-drawn diagram throws NotLoadedError naming extension "hand-drawn".
    let thrown: unknown;
    try {
      m.renderSync(HAND_DRAWN, { id: 'x' });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(NotLoadedError);
    expect((thrown as NotLoadedError).code).toBe('NOT_LOADED');
    expect((thrown as NotLoadedError).missing).toEqual([{ kind: 'extension', name: 'hand-drawn' }]);

    // prepare() loads it so renderSync() succeeds with eager-identical output.
    await m.prepare(HAND_DRAWN);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(m.renderSync(HAND_DRAWN, { id: 'x' }).svg).toBe(eagerHand.svg);

    // preload({ extensions: ['hand-drawn'] }) also loads it for renderSync().
    const { loader: loader2, spy: spy2 } = spiedLoader();
    const m2 = createMermaid();
    await m2.registerExternalDiagrams([loader2]);
    await m2.preload({ types: ['flowchart'], extensions: ['hand-drawn'] });
    expect(spy2).toHaveBeenCalledTimes(1);
    expect(m2.renderSync(HAND_DRAWN, { id: 'x' }).svg).toBe(eagerHand.svg);
  });
});
