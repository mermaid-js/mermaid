import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { REPO_ROOT } from '../corpus.ts';

const fixture = (name: string) =>
  readFileSync(join(REPO_ROOT, 'e2e/diagrams/state-diagram-v2', name + '.mmd'), 'utf8');

const nested = fixture('baseline/composites/to-nested-descendant');
const dense = fixture('pr-check/should-render-edge-labels-correctly-with-multiple-transitions');

it.each(['ascii', 'unicode'] as const)(
  'warns about an arrow into Outer directly over the line to Deeper in %s',
  async (charset) => {
    const result = await createMermaid().render('s', nested, {
      format: 'ascii',
      ascii: { charset },
    });
    const warnings = result.warnings.filter((w) => w.code === 'ASCII_ROUTE');
    expect(warnings).toHaveLength(1);
    // Start --> Deep also crosses Outer. It does not attach to its border.
    expect(warnings[0]?.astIds).toEqual(['edge0', 'edge4']);
    expect(warnings[0]?.message).toContain('composite border');
    expect(warnings[0]?.message).not.toContain('No free lane');
    expect(result.text).toContain('Deeper');
  }
);

it('groups adjacent arrivals and departures in a single state transition warning', async () => {
  const result = await createMermaid().render('s', dense, { format: 'ascii', styled: true });
  const warnings = result.warnings.filter((w) => w.code === 'ASCII_ROUTE');
  expect(warnings).toHaveLength(1);
  const ids = warnings[0]?.astIds ?? [];
  // State4 and State7 each have an outgoing stroke right beside an arrowhead.
  expect(ids).toEqual(expect.arrayContaining(['edge2', 'edge5', 'edge9', 'edge13']));
  expect(new Set(ids).size).toBe(ids.length);
  expect(warnings[0]!.message).toContain('state transitions');
});

it('keeps a simple entry and exit on opposite sides quiet', async () => {
  const source = `stateDiagram-v2
    [*] --> Outer
    state Outer {
      Ready --> Done
    }
    Outer --> [*]`;
  const result = await createMermaid().render('s', source, { format: 'ascii' });
  expect(result.warnings.filter((w) => w.code === 'ASCII_ROUTE')).toEqual([]);
});

it('does not report text grid contacts in SVG output', async () => {
  const result = await createMermaid().render('s', nested);
  expect(result.warnings.some((w) => w.code === 'ASCII_ROUTE')).toBe(false);
});

it('does not count a crossing as an entry or carry a port over to the next render', async () => {
  const api = createMermaid();
  const first = await api.render('s', nested, { format: 'ascii' });
  expect(first.warnings.some((w) => w.code === 'ASCII_ROUTE')).toBe(true);

  // Keep Start --> Deep crossing both frames, but remove the arrow into Outer.
  const crossing = nested.replace('[*] --> Outer', '');
  const second = await api.render('s', crossing, { format: 'ascii' });
  expect(second.text).toContain('Start');
  expect(second.text).toContain('Outer');
  expect(second.warnings.filter((w) => w.code === 'ASCII_ROUTE')).toEqual([]);
});
