import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { REPO_ROOT } from './index.ts';

// Subgraph title positions (mermaid-js/mermaid#2977, D624, D899), through
// `createMermaid().render()`: `id@{ titlePosition }` for one subgraph, then
// `flowchart.groupTitlePosition`, then the top-level `groupTitlePosition`.
const DIR = join(REPO_ROOT, 'e2e/diagrams/flowchart');

interface Cluster {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** Where the title is in the frame, each 0 to 1: 0.5 is the middle. */
  across: number;
  down: number;
}

const CLUSTER =
  /<g class="cluster[^"]*" data-id="([^"]*)"[^>]*><rect x="([^"]*)" y="([^"]*)" width="([^"]*)" height="([^"]*)"[^>]*\/><text class="cluster-label"[^>]* x="([^"]*)" y="([^"]*)"/g;

interface Options {
  /** Site config, as `initialize()` takes it. */
  site?: Record<string, unknown>;
  /** A change to the fixture's text before it is rendered. */
  edit?: (source: string) => string;
}

async function render(name: string, { site = {}, edit = (s) => s }: Options = {}) {
  const m = createMermaid();
  m.initialize({ deterministic: true, ...site });
  const source = edit(await readFile(join(DIR, name), 'utf8'));
  const { svg, warnings } = await m.render('mermaid-0', source);
  const clusters = new Map<string, Cluster>();
  for (const [, id, ...numbers] of svg.matchAll(CLUSTER)) {
    const [x, y, width, height, tx, ty] = numbers.map(Number) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    clusters.set(id!, {
      left: x,
      right: x + width,
      top: y,
      bottom: y + height,
      across: (tx - x) / width,
      down: (ty - y) / height,
    });
  }
  return { svg, clusters, warnings };
}

describe('flowchart subgraph title position', () => {
  it('puts each subgraph title where its own titlePosition says', async () => {
    const { clusters, warnings } = await render(
      'baseline/subgraphs/title-position-per-subgraph.mmd'
    );
    expect(warnings).toEqual([]);
    const at = (id: string) => clusters.get(id)!;
    for (const id of ['tl', 'tc', 'tr', 'plain', 'inner']) expect(at(id).down).toBeLessThan(0.3);
    for (const id of ['bl', 'bc', 'br']) expect(at(id).down).toBeGreaterThan(0.7);
    for (const id of ['tl', 'bl']) expect(at(id).across).toBeLessThan(0.4);
    for (const id of ['tr', 'br']) expect(at(id).across).toBeGreaterThan(0.6);
    for (const id of ['tc', 'bc', 'plain', 'inner']) expect(at(id).across).toBeCloseTo(0.5, 2);
  });

  it('draws top-center as it draws a subgraph with no position', async () => {
    const { clusters } = await render('baseline/subgraphs/title-position-per-subgraph.mmd');
    const [set, unset] = [clusters.get('tc')!, clusters.get('plain')!];
    expect(set.bottom - set.top).toBeCloseTo(unset.bottom - unset.top, 2);
    expect(set.right - set.left).toBeCloseTo(unset.right - unset.left, 2);
    expect(set.down).toBeCloseTo(unset.down, 4);
  });

  it('keeps a subgraph the same size with its title at the bottom', async () => {
    const { clusters } = await render('baseline/subgraphs/title-position-per-subgraph.mmd');
    const [top, low] = [clusters.get('tl')!, clusters.get('bl')!];
    expect(low.bottom - low.top).toBeCloseTo(top.bottom - top.top, 2);
    expect(low.right - low.left).toBeCloseTo(top.right - top.left, 2);
  });

  it('follows flowchart.groupTitlePosition, and a subgraph overrides it', async () => {
    const all = await render('baseline/subgraphs/title-position-config.mmd');
    expect(all.warnings).toEqual([]);
    const only = all.clusters.get('handlers.py')!;
    expect(only.across).toBeLessThan(0.4);
    expect(only.down).toBeGreaterThan(0.7);

    const mixed = await render('baseline/subgraphs/title-position-edge-from-above.mmd');
    expect(mixed.warnings).toEqual([]);
    const items = mixed.clusters.get('Items')!;
    expect(items.across).toBeLessThan(0.4);
    expect(items.down).toBeLessThan(0.3);
    const notes = mixed.clusters.get('Notes')!;
    expect(notes.across).toBeCloseTo(0.5, 2);
    expect(notes.down).toBeGreaterThan(0.7);
  });

  it('ignores a value that is not a position, with one warning each', async () => {
    const { clusters, warnings } = await render('nightly-check/title-position-unknown.mmd');
    expect(warnings.map((w) => w.code)).toEqual([
      'FLOWCHART_CONFIG_IGNORED',
      'FLOWCHART_TITLE_POSITION',
    ]);
    expect(warnings[0]).toMatchObject({ path: 'flowchart.groupTitlePosition' });
    expect(warnings[0]!.message).toContain('flowchart.groupTitlePosition');
    expect(warnings[1]!.message).toContain('"two"');
    for (const c of clusters.values()) {
      expect(c.across).toBeCloseTo(0.5, 2);
      expect(c.down).toBeLessThan(0.3);
    }
  });

  it('takes the top-level groupTitlePosition where nothing stronger is set', async () => {
    const { clusters, warnings } = await render(
      'baseline/subgraphs/title-position-per-subgraph.mmd',
      { site: { groupTitlePosition: 'top-right' } }
    );
    expect(warnings).toEqual([]);
    const at = (id: string) => clusters.get(id)!;
    // No own value: the top-level key.
    expect(at('plain').across).toBeGreaterThan(0.6);
    expect(at('plain').down).toBeLessThan(0.3);
    // `inner` does not take the bottom-right of `br`, the subgraph it is nested in. (Its title
    // nearly fills its width, so top-right and top-center are too close to tell apart.)
    expect(at('inner').down).toBeLessThan(0.3);
    // An own value wins over the top-level key.
    expect(at('bl').across).toBeLessThan(0.4);
    expect(at('bl').down).toBeGreaterThan(0.7);
    expect(at('tc').across).toBeCloseTo(0.5, 2);
  });

  it('puts flowchart.groupTitlePosition over the top-level key, from any source', async () => {
    // The flowchart key in front matter, the top-level key from the site.
    const site = await render('baseline/subgraphs/title-position-config.mmd', {
      site: { groupTitlePosition: 'top-right' },
    });
    expect(site.warnings).toEqual([]);
    const fromSite = site.clusters.get('handlers.py')!;
    expect(fromSite.across).toBeLessThan(0.4);
    expect(fromSite.down).toBeGreaterThan(0.7);

    // The top-level key in front matter, the flowchart key from the site.
    const text = await render('baseline/subgraphs/title-position-config.mmd', {
      site: { flowchart: { groupTitlePosition: 'bottom-left' } },
      edit: (s) =>
        s.replace(
          '  flowchart:\n    groupTitlePosition: bottom-left',
          '  groupTitlePosition: top-right'
        ),
    });
    expect(text.warnings).toEqual([]);
    const fromText = text.clusters.get('handlers.py')!;
    expect(fromText.across).toBeLessThan(0.4);
    expect(fromText.down).toBeGreaterThan(0.7);
  });

  it("puts a subgraph's own titlePosition over both keys", async () => {
    const { clusters, warnings } = await render(
      'baseline/subgraphs/title-position-edge-from-above.mmd',
      { site: { groupTitlePosition: 'bottom-right' } }
    );
    expect(warnings).toEqual([]);
    // `flowchart.groupTitlePosition: top-left` over the top-level key.
    const items = clusters.get('Items')!;
    expect(items.across).toBeLessThan(0.4);
    expect(items.down).toBeLessThan(0.3);
    // `Notes@{ titlePosition: bottom-center }` over both.
    const notes = clusters.get('Notes')!;
    expect(notes.across).toBeCloseTo(0.5, 2);
    expect(notes.down).toBeGreaterThan(0.7);
  });

  it('reports flowchart.subGraphTitlePosition as an unknown key, and ignores it', async () => {
    const fixture = 'baseline/subgraphs/title-position-config.mmd';
    const old = await render(fixture, {
      edit: (s) => s.replace('groupTitlePosition: bottom', 'subGraphTitlePosition: bottom'),
    });
    expect(old.warnings.map((w) => [w.code, w.path])).toEqual([
      ['CONFIG_UNKNOWN_KEY', 'flowchart.subGraphTitlePosition'],
    ]);
    // Drawn as with no position set.
    const unset = await render(fixture, {
      edit: (s) => s.replace('groupTitlePosition: bottom-left', 'nodeSpacing: 50'),
    });
    expect(old.svg).toBe(unset.svg);
  });

  it('ignores a top-level value that is not a position, with one warning', async () => {
    const { clusters, warnings } = await render(
      'baseline/subgraphs/title-position-per-subgraph.mmd',
      { site: { groupTitlePosition: 'middle' } }
    );
    expect(warnings.map((w) => [w.code, w.path])).toEqual([
      ['FLOWCHART_CONFIG_IGNORED', 'groupTitlePosition'],
    ]);
    expect(clusters.get('plain')!.across).toBeCloseTo(0.5, 2);
    expect(clusters.get('plain')!.down).toBeLessThan(0.3);
  });

  it('does not warn on an invalid top-level value when flowchart.groupTitlePosition is valid', async () => {
    const { clusters, warnings } = await render(
      'baseline/subgraphs/title-position-per-subgraph.mmd',
      { site: { groupTitlePosition: 'middle', flowchart: { groupTitlePosition: 'top-left' } } }
    );
    expect(warnings).toEqual([]);
    expect(clusters.get('plain')!.across).toBeLessThan(0.4);
    expect(clusters.get('plain')!.down).toBeLessThan(0.3);
  });

  it('falls back to the top-level key past a flowchart value that is not a position', async () => {
    const { clusters, warnings } = await render('nightly-check/title-position-unknown.mmd', {
      site: { groupTitlePosition: 'top-right' },
    });
    expect(warnings.map((w) => w.code)).toEqual([
      'FLOWCHART_CONFIG_IGNORED',
      'FLOWCHART_TITLE_POSITION',
    ]);
    expect(warnings[0]!.message).toContain('using top-right');
    for (const c of clusters.values()) {
      expect(c.across).toBeGreaterThan(0.6);
      expect(c.down).toBeLessThan(0.3);
    }
  });

  it('leaves text output as it is', async () => {
    const m = createMermaid();
    m.initialize({ deterministic: true });
    const source = await readFile(
      join(DIR, 'baseline/subgraphs/title-position-config.mmd'),
      'utf8'
    );
    // The same diagram with the key at a value that changes nothing.
    const plain = source.replace('groupTitlePosition: bottom-left', 'nodeSpacing: 50');
    const moved = await m.render('mermaid-0', source, { format: 'ascii' });
    const kept = await m.render('mermaid-0', plain, { format: 'ascii' });
    expect(moved.text).toContain('handlers.py');
    expect(moved.text).toBe(kept.text);
    expect(moved.warnings).toEqual(kept.warnings);
  });
});

// `flowchart.subGraphTitleMargin` (D936, mermaid-js/mermaid#9222): a title at the top is drawn
// `top` lower in a frame grown by as much; `bottom` changes nothing, as in v12.4.1.
describe('flowchart.subGraphTitleMargin', () => {
  const FIXTURE = 'baseline/subgraphs/title-position-per-subgraph.mmd';
  const margin = (m: unknown) => ({ site: { flowchart: { subGraphTitleMargin: m } } });
  const titleY = (c: Cluster) => c.top + c.down * (c.bottom - c.top);

  it('draws each title at the top lower by top, in a frame grown to fit it', async () => {
    const plain = await render(FIXTURE);
    const moved = await render(FIXTURE, margin({ top: 20 }));
    expect(moved.warnings).toEqual([]);
    expect([...moved.clusters.keys()]).toEqual([...plain.clusters.keys()]);
    for (const [id, was] of plain.clusters) {
      const now = moved.clusters.get(id)!;
      if (['tl', 'tc', 'tr', 'plain', 'inner'].includes(id)) {
        // 20 px further from the frame's top edge, and the frame 20 px taller for it.
        expect(titleY(now) - now.top - (titleY(was) - was.top)).toBeCloseTo(20, 6);
        expect(now.bottom - now.top - (was.bottom - was.top)).toBeGreaterThanOrEqual(20 - 1e-6);
      } else {
        // A title at the bottom keeps its place in its frame.
        expect(now.bottom - titleY(now)).toBeCloseTo(was.bottom - titleY(was), 6);
      }
    }
  });

  it('moves a title that auto places at the top, and none that it places at the bottom', async () => {
    // `picking` and `checks` stay at the top; `shipping` and `returns` go to the bottom.
    const AUTO = 'nightly-check/title-position-auto.mmd';
    const plain = await render(AUTO);
    const moved = await render(AUTO, margin({ top: 20 }));
    expect(moved.warnings).toEqual(plain.warnings);
    for (const id of ['picking', 'checks']) {
      const [was, now] = [plain.clusters.get(id)!, moved.clusters.get(id)!];
      expect(titleY(now) - now.top - (titleY(was) - was.top)).toBeCloseTo(20, 6);
    }
    for (const id of ['shipping', 'returns']) {
      const [was, now] = [plain.clusters.get(id)!, moved.clusters.get(id)!];
      expect(now.bottom - titleY(now)).toBeCloseTo(was.bottom - titleY(was), 6);
      expect(now.bottom - now.top).toBeCloseTo(was.bottom - was.top, 6);
    }
  });

  it('moves a title the same 20 px with the compass layout, which insets titles', async () => {
    const site = (m?: unknown) => ({ site: { layout: 'compass', ...margin(m).site } });
    const plain = await render(FIXTURE, site());
    const moved = await render(FIXTURE, site({ top: 20 }));
    expect(moved.warnings).toEqual(plain.warnings);
    for (const id of ['tl', 'tc', 'tr', 'plain', 'inner']) {
      const [was, now] = [plain.clusters.get(id)!, moved.clusters.get(id)!];
      expect(titleY(now) - now.top - (titleY(was) - was.top)).toBeCloseTo(20, 6);
    }
  });

  it('leaves a swimlane render as it is, as that layout places its titles itself', async () => {
    const site = (m?: unknown) => ({ site: { layout: 'swimlane', ...margin(m).site } });
    const plain = await render(FIXTURE, site());
    const moved = await render(FIXTURE, site({ top: 20 }));
    expect(moved.svg).toBe(plain.svg);
  });

  it('draws as without the key when only bottom is set', async () => {
    const plain = await render(FIXTURE);
    const bottom = await render(FIXTURE, margin({ bottom: 40 }));
    expect(bottom.warnings).toEqual([]);
    expect(bottom.svg).toBe(plain.svg);
  });

  it('ignores a top that is not a length, with one warning', async () => {
    const plain = await render(FIXTURE);
    const bad = await render(FIXTURE, margin({ top: '20px' }));
    expect(bad.warnings.map((w) => [w.code, w.path])).toEqual([
      ['FLOWCHART_CONFIG_IGNORED', 'flowchart.subGraphTitleMargin.top'],
    ]);
    expect(bad.svg).toBe(plain.svg);
  });

  it('ignores a margin that is not an object, with one warning', async () => {
    const plain = await render(FIXTURE);
    for (const value of [20, '20', [20]]) {
      const bad = await render(FIXTURE, margin(value));
      expect(bad.warnings.map((w) => [w.code, w.path])).toEqual([
        ['FLOWCHART_CONFIG_IGNORED', 'flowchart.subGraphTitleMargin'],
      ]);
      expect(bad.svg).toBe(plain.svg);
    }
  });
});
