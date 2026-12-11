/**
 * Lazy loader for `@mermaid-js/plugin-icons` (mermaid-js/mermaid-v13#1712, D909).
 */
import { describe, expect, it, vi } from 'vitest';
import { createMermaid, NotLoadedError, type IconifyJSON } from 'mermaid';
import { icons } from './index.ts';
import { iconsLoader } from './loader.ts';

const PLAIN = 'flowchart LR\n  A[Start] --> B(End)\n';
const LABEL_ICON = 'flowchart LR\n  A["fa:fa-car Drive"] --> B\n';
const SHAPE_ICON = 'flowchart LR\n  A@{ icon: "fa:car", label: "Car" } --> B\n';

const FA_PACK: IconifyJSON = {
  prefix: 'fa',
  width: 24,
  height: 24,
  icons: {
    car: { body: '<path d="M2 12h20v6H2z" fill="currentColor"/>' },
  },
};

function spiedLoader() {
  const spy = vi.fn(() => iconsLoader.load());
  return { loader: { ...iconsLoader, load: spy }, spy };
}

describe('@mermaid-js/plugin-icons/loader (D909)', () => {
  it('stays unloaded for plain flowcharts (even with registered packs) and loads on first icon', async () => {
    const plain = await createMermaid().render('x', PLAIN);
    const eager = createMermaid();
    await eager.registerExternalDiagrams([icons]);
    eager.registerIconPacks([{ name: 'fa', icons: FA_PACK }]);
    const eagerLabel = await eager.render('x', LABEL_ICON);
    const eagerShape = await eager.render('x', SHAPE_ICON);

    const { loader, spy } = spiedLoader();
    const packSpy = vi.fn(async () => FA_PACK);
    const m = createMermaid();
    await m.registerExternalDiagrams([loader]);
    m.registerIconPacks([{ name: 'fa', loader: packSpy }]);
    expect(spy).not.toHaveBeenCalled();

    // Plain flowchart: neither plugin body nor icon pack loads; no ICON_PACKS_UNSUPPORTED warning.
    const rPlain = await m.render('x', PLAIN);
    expect(spy).not.toHaveBeenCalled();
    expect(packSpy).not.toHaveBeenCalled();
    expect(rPlain.svg).toBe(plain.svg);
    expect(rPlain.warnings).toEqual([]);

    // ASCII render with an icon never loads plugin-icons.
    await m.render('x', LABEL_ICON, { format: 'ascii' });
    expect(spy).not.toHaveBeenCalled();

    // Label icon: loads plugin body AND async pack in one render, byte-identical to eager.
    const rLabel = await m.render('x', LABEL_ICON);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(packSpy).toHaveBeenCalledTimes(1);
    expect(rLabel.svg).toBe(eagerLabel.svg);
    expect(rLabel.warnings).toEqual(eagerLabel.warnings);

    // Shape icon: matches eager byte-for-byte.
    const rShape = await m.render('x', SHAPE_ICON);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(rShape.svg).toBe(eagerShape.svg);
    expect(rShape.warnings).toEqual(eagerShape.warnings);

    // Plain flowchart after loading: still byte-identical to plain mermaid.
    const rPlainAfter = await m.render('x', PLAIN);
    expect(rPlainAfter.svg).toBe(plain.svg);
    expect(rPlainAfter.warnings).toEqual([]);
  });

  it('loads on shape icons alone (when no label contains fa:fa-)', async () => {
    const eager = createMermaid();
    await eager.registerExternalDiagrams([icons]);
    eager.registerIconPacks([{ name: 'fa', icons: FA_PACK }]);
    const eagerShape = await eager.render('x', SHAPE_ICON);

    const { loader, spy } = spiedLoader();
    const m = createMermaid();
    await m.registerExternalDiagrams([loader]);
    m.registerIconPacks([{ name: 'fa', loader: async () => FA_PACK }]);

    const rShape = await m.render('x', SHAPE_ICON);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(rShape.svg).toBe(eagerShape.svg);
  });

  it('throws NOT_LOADED on renderSync until prepare() or preload() loads it', async () => {
    const eager = createMermaid();
    await eager.registerExternalDiagrams([icons]);
    eager.registerIconPacks([{ name: 'fa', icons: FA_PACK }]);
    const eagerLabel = await eager.render('x', LABEL_ICON);

    const { loader, spy } = spiedLoader();
    const packSpy = vi.fn(async () => FA_PACK);
    const m = createMermaid();
    await m.registerExternalDiagrams([loader]);
    m.registerIconPacks([{ name: 'fa', loader: packSpy }]);
    await m.preload({ types: ['flowchart'] });

    // Plain flowchart succeeds synchronously without loading icons.
    expect(() => m.renderSync(PLAIN, { id: 'x' })).not.toThrow();
    expect(spy).not.toHaveBeenCalled();

    // Icon diagram throws NotLoadedError naming extension "icons".
    let thrown: unknown;
    try {
      m.renderSync(LABEL_ICON, { id: 'x' });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(NotLoadedError);
    expect((thrown as NotLoadedError).code).toBe('NOT_LOADED');
    expect((thrown as NotLoadedError).missing).toEqual([{ kind: 'extension', name: 'icons' }]);

    // Single prepare() loads BOTH the icons plugin body AND the async icon pack.
    await m.prepare(LABEL_ICON);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(packSpy).toHaveBeenCalledTimes(1);
    expect(m.renderSync(LABEL_ICON, { id: 'x' }).svg).toBe(eagerLabel.svg);

    // preload({ extensions: ['icons'], iconPacks: ['fa'] }) also satisfies renderSync().
    const { loader: loader2, spy: spy2 } = spiedLoader();
    const m2 = createMermaid();
    await m2.registerExternalDiagrams([loader2]);
    m2.registerIconPacks([{ name: 'fa', loader: async () => FA_PACK }]);
    await m2.preload({ types: ['flowchart'], extensions: ['icons'], iconPacks: ['fa'] });
    expect(spy2).toHaveBeenCalledTimes(1);
    expect(m2.renderSync(LABEL_ICON, { id: 'x' }).svg).toBe(eagerLabel.svg);
  });
});
