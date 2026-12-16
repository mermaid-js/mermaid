import { describe, expect, it } from 'vitest';
import { CORE_DEFAULTS, resolveConfig } from '../config/index.ts';
import { layered, pxProfile } from '../layout/index.ts';
import { DEFAULT_LIMITS } from '../limits/index.ts';
import { checkColor, type Attrs, type StopColor } from '../svg/index.ts';
import { tableMeasurer } from '../text/index.ts';
import { createTheme, loadTheme } from '../theme/index.ts';
import { drawDiagram } from './draw.ts';
import type { DiagramPlugin, RenderContext } from './types.ts';

async function makeContext(): Promise<RenderContext> {
  const theme = createTheme(await loadTheme('default'));
  return {
    config: resolveConfig(CORE_DEFAULTS, {}),
    measurer: tableMeasurer,
    units: pxProfile,
    theme,
    securityLevel: 'strict',
    idPrefix: 'm',
    version: '13.0.0',
    layout: layered,
    limits: DEFAULT_LIMITS,
    warn: () => undefined,
  };
}

function stubPlugin(render: DiagramPlugin<null, null>['render']): DiagramPlugin<null, null> {
  return {
    id: 'stub',
    layoutKind: 'custom',
    detector: () => false,
    parse: () => ({ lean: true, model: null, diagnostics: [] }),
    render,
  };
}

describe('drawDiagram rootSize vs VIEW_BOX (review C5)', () => {
  it('returns 0x0 when viewBox is non-enumerable on <svg> attrs', async () => {
    const ctx = await makeContext();
    const plugin = stubPlugin((_m, _l, _c, w) => {
      const attrs: Attrs = {};
      Object.defineProperty(attrs, 'viewBox', {
        value: [0, 0, 100, 50],
        enumerable: false,
      });
      w.open('svg', attrs);
      w.close();
    });
    const drawn = drawDiagram(plugin, null, ctx);
    expect(drawn.svg).toBe('<svg/>');
    expect(drawn.width).toBe(0);
    expect(drawn.height).toBe(0);
  });

  it('reads a getter viewBox once and matches the written SVG', async () => {
    const ctx = await makeContext();
    let reads = 0;
    const plugin = stubPlugin((_m, _l, _c, w) => {
      const attrs = {
        get viewBox(): readonly [number, number, number, number] {
          reads++;
          return reads === 1 ? [0, 0, 40, 20] : [0, 0, 99, 88];
        },
      } as Attrs;
      w.open('svg', attrs);
      w.close();
    });
    const drawn = drawDiagram(plugin, null, ctx);
    expect(reads).toBe(1);
    expect(drawn.svg).toBe('<svg viewBox="0 0 40 20"/>');
    expect(drawn.width).toBe(40);
    expect(drawn.height).toBe(20);
  });

  it('reports the size written into the viewBox when the tuple reads differently each time', async () => {
    const ctx = await makeContext();
    let reads = 0;
    const viewBox = [0, 0, 0, 20] as unknown as [number, number, number, number];
    Object.defineProperty(viewBox, 2, {
      get: () => (++reads <= 2 ? 40 : 99),
      enumerable: true,
    });
    const plugin = stubPlugin((_m, _l, _c, w) => {
      w.open('svg', { viewBox });
      w.close();
    });
    const drawn = drawDiagram(plugin, null, ctx);
    expect(drawn.svg).toBe('<svg viewBox="0 0 40 20"/>');
    expect([drawn.width, drawn.height]).toEqual([40, 20]);
  });

  it('reports 0x0 for a fallback root after a root open that failed part way', async () => {
    const ctx = await makeContext();
    const plugin = stubPlugin((_m, _l, _c, w) => {
      try {
        w.open('svg', { viewBox: [0, 0, 40, 20], width: NaN });
      } catch {
        w.leaf('svg');
      }
    });
    const drawn = drawDiagram(plugin, null, ctx);
    expect(drawn.svg).toBe('<svg/>');
    expect([drawn.width, drawn.height]).toEqual([0, 0]);
  });

  it('matches VIEW_BOX regex on edge-case viewBox values and root tags', async () => {
    const ctx = await makeContext();
    const cases: readonly {
      name: string;
      write: DiagramPlugin<null, null>['render'];
      width: number;
      height: number;
    }[] = [
      {
        name: 'negative width',
        write: (_m, _l, _c, w) => {
          w.open('svg', { viewBox: [0, 0, -10, 20] });
          w.close();
        },
        width: 0,
        height: 0,
      },
      {
        name: 'scientific notation width',
        write: (_m, _l, _c, w) => {
          w.open('svg', { viewBox: [0, 0, 1e25, 20] });
          w.close();
        },
        width: 0,
        height: 0,
      },
      {
        name: 'fractional viewBox',
        write: (_m, _l, _c, w) => {
          w.open('svg', { viewBox: [-1.5, -2.25, 100.5, 50.25] });
          w.close();
        },
        width: 100.5,
        height: 50.25,
      },
      {
        name: 'negative zero viewBox',
        write: (_m, _l, _c, w) => {
          w.open('svg', { viewBox: [-0, -0, -0, -0] });
          w.close();
        },
        width: 0,
        height: 0,
      },
      {
        name: 'string viewBox',
        write: (_m, _l, _c, w) => {
          w.open('svg', { viewBox: '0 0 80 40' as unknown as Attrs['viewBox'] });
          w.close();
        },
        width: 80,
        height: 40,
      },
      {
        name: 'non-svg root wrapping nested svg',
        write: (_m, _l, _c, w) => {
          w.open('g');
          w.open('svg', { viewBox: [0, 0, 50, 50] });
          w.close();
          w.close();
        },
        width: 0,
        height: 0,
      },
      {
        name: 'svg with user gradient defs inserted by withDefs',
        write: (_m, _l, _c, w) => {
          w.open('svg', { viewBox: [0, 0, 120, 60] });
          const fill = w.linearGradient({
            x1: 0,
            x2: 10,
            from: checkColor('#000') as StopColor,
            to: checkColor('#fff') as StopColor,
          });
          w.leaf('rect', { width: 10, height: 10, fill });
          w.close();
        },
        width: 120,
        height: 60,
      },
    ];
    for (const c of cases) {
      const drawn = drawDiagram(stubPlugin(c.write), null, ctx);
      expect(Object.is(drawn.width, c.width), `${c.name}: width`).toBe(true);
      expect(Object.is(drawn.height, c.height), `${c.name}: height`).toBe(true);
    }
  });

  it('reads final SVG dimensions when a supplied EdgeStep overrides finish() on the same writer', async () => {
    const ctx = await makeContext();
    const plugin = stubPlugin((_m, _l, _c, w) => {
      w.open('svg', { viewBox: [0, 0, 40, 20] });
      w.close();
    });
    const drawn = drawDiagram(plugin, null, ctx, undefined, (w) => {
      const orig = w.finish.bind(w);
      w.finish = () => orig().replace('0 0 40 20', '0 0 20 10');
      return w;
    });
    expect(drawn.svg).toContain('viewBox="0 0 20 10"');
    expect([drawn.width, drawn.height]).toEqual([20, 10]);
  });
});
