/**
 * `layout: swimlane` on every first-party graph type (D535, D862, #690). Any graph type may
 * select the engine, but only a plugin that declares a `swimlane` lane part (`layoutParts`)
 * draws lanes. Every other one keeps the engine's placement and warns
 * `SWIMLANE_LANES_NOT_DRAWN` once. The types come from the registry, not from a list here, and
 * each is drawn from the first corpus fixture `detectType` gives it, so a new graph type is
 * checked without touching this file.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { layered } from '@mermaid-js/core/layout';
import { describe, expect, it } from 'vitest';
import { FIRST_PARTY } from './generated/registry.gen.ts';
import { createMermaid } from './index.ts';
import type { AnyPlugin } from '@mermaid-js/mermaid-base/internal';

const CORPUS = fileURLToPath(new URL('../../../e2e/diagrams', import.meta.url));
const CODE = 'SWIMLANE_LANES_NOT_DRAWN';

/** Every `.mmd` file under `dir`, sorted, so the fixture each type takes is stable. */
function mmdFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.mmd'))
    .map((f) => join(dir, f))
    .sort();
}

/** The first-party graph plugins, by id, loaded through the registry's own entries. */
async function graphPlugins(): Promise<Map<string, AnyPlugin>> {
  const byType = new Map<string, AnyPlugin>();
  for (const entry of FIRST_PARTY) {
    if (!entry.load || !(entry.formats ?? ['svg']).includes('svg')) continue;
    const plugin = await entry.load();
    if (plugin.layoutKind === 'graph') byType.set(entry.type, plugin);
  }
  return byType;
}

/**
 * One fixture per graph plugin id: the first that `detectType` gives one of its types and that
 * sets no layout of its own, in front matter or a directive. Stops once every id has one, so
 * the walk stays bounded as the corpus grows.
 */
function fixtures(byType: ReadonlyMap<string, AnyPlugin>): Map<string, string> {
  const m = createMermaid();
  const ids = new Set([...byType.values()].map((p) => p.id));
  const found = new Map<string, string>();
  for (const file of mmdFiles(CORPUS)) {
    if (found.size === ids.size) break;
    const text = readFileSync(file, 'utf8');
    if (/\blayout\b|%%\{/.test(text)) continue;
    let type: string;
    try {
      type = m.detectType(text);
    } catch {
      continue;
    }
    const id = byType.get(type)?.id;
    if (id !== undefined && !found.has(id)) found.set(id, file);
  }
  return found;
}

describe('layout: swimlane on each graph type (D862, #690)', async () => {
  const byType = await graphPlugins();
  const plugins = new Map([...byType.values()].map((p) => [p.id, p]));
  const files = fixtures(byType);

  it('finds a fixture for every first-party graph type', () => {
    expect([...files.keys()].sort()).toEqual([...plugins.keys()].sort());
  });

  it.each([...files].map(([id, file]) => [id, relative(CORPUS, file), file] as const))(
    '%s (%s): warns once unless its plugin draws lanes',
    async (id, _name, file) => {
      const m = createMermaid();
      m.initialize({ deterministic: true, layout: 'swimlane' });
      const r = await m.render('s', readFileSync(file, 'utf8'));
      const lanes = plugins.get(id)!.layoutParts?.has('swimlane') === true;
      expect(r.warnings.filter((w) => w.code === CODE)).toHaveLength(lanes ? 0 : 1);
    }
  );

  const codes = (r: { warnings: readonly { code: string }[] }) => r.warnings.map((w) => w.code);
  // The table's own fixtures, which set no layout: class draws no lanes, agentflow has text output.
  const CLASS = readFileSync(files.get('class')!, 'utf8');

  it('says nothing with another layout', async () => {
    const m = createMermaid();
    m.initialize({ deterministic: true });
    expect(codes(await m.render('s', CLASS))).not.toContain(CODE);
  });

  it('says nothing in text output, which lays out with layered (ASCII_DROPPED says so)', async () => {
    const m = createMermaid();
    m.initialize({ deterministic: true, layout: 'swimlane' });
    const text = readFileSync(files.get('agentflow')!, 'utf8');
    const r = await m.render('s', text, { format: 'ascii' });
    expect(codes(r)).toContain('ASCII_DROPPED');
    expect(codes(r)).not.toContain(CODE);
  });

  it('says nothing when an integrator replaced the swimlane engine', async () => {
    const m = createMermaid();
    m.initialize({ deterministic: true, layout: 'swimlane' });
    m.registerLayoutLoaders([{ name: 'swimlane', loader: () => Promise.resolve(layered) }]);
    expect(codes(await m.render('s', CLASS))).not.toContain(CODE);
  });
});
