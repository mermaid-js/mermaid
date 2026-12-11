/**
 * Contract test for `@mermaid-js/mermaid-max` (D911, mermaid-js/mermaid-v13#1714):
 * every corpus fixture (`e2e/diagrams/**\/*.mmd`) that renders without warnings in `mermaid`
 * must produce the exact same SVG string in `@mermaid-js/mermaid-max`.
 */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createMermaid as createStandardMermaid } from 'mermaid';
import { createMermaid as createMaxMermaid } from '@mermaid-js/mermaid-max';
import { corpusFromDir, REPO_ROOT } from './corpus.ts';
import {
  assertMermaidMaxContract,
  checkMermaidMaxContract,
  type ContractRenderer,
} from './mermaid-max-contract.ts';

const CORPUS_DIR = 'e2e/diagrams';
const DEFAULT_NOW = Date.UTC(2024, 0, 10, 12);
const RENDER_ID = 'mermaid-0';

function deterministicPair(): { std: ContractRenderer; max: ContractRenderer } {
  const std = createStandardMermaid();
  std.initialize({ deterministic: true });
  const max = createMaxMermaid();
  max.initialize({ deterministic: true });
  return { std, max };
}

describe('mermaid-max contract checker (D911)', () => {
  it('skips fixtures that warn or throw in mermaid and compares warning-free fixtures', async () => {
    const { std, max } = deterministicPair();
    const items = [
      { id: 'fixtures/plain.mmd', source: 'flowchart LR\n  A[Start] --> B[End]\n' },
      {
        id: 'fixtures/warns-hand-drawn.mmd',
        source: '---\nconfig:\n  look: handDrawn\n---\nflowchart LR\n  A --> B\n',
      },
      { id: 'fixtures/invalid-syntax.mmd', source: 'not a valid diagram at all @@@' },
    ];

    const report = await checkMermaidMaxContract(items, std, max, {
      id: RENDER_ID,
      now: DEFAULT_NOW,
    });

    expect(report.compared).toBe(1);
    expect(report.skipped).toBe(2);
    expect(report.diffs).toEqual([]);
    expect(() => assertMermaidMaxContract(report)).not.toThrow();
  });

  it('fails and names the fixture when mermaid-max produces a deliberate SVG difference', async () => {
    const { std, max } = deterministicPair();
    const alteredMax: ContractRenderer = {
      async render(id, text, options) {
        const res = await max.render(id, text, options);
        return text.includes('Altered')
          ? { ...res, svg: `${res.svg}<!-- deliberate diff -->` }
          : res;
      },
    };
    const items = [
      { id: 'fixtures/same.mmd', source: 'flowchart LR\n  A[Same] --> B\n' },
      { id: 'fixtures/deliberate-diff.mmd', source: 'flowchart LR\n  A[Altered] --> B\n' },
    ];

    const report = await checkMermaidMaxContract(items, std, alteredMax, {
      id: RENDER_ID,
      now: DEFAULT_NOW,
    });

    expect(report.compared).toBe(2);
    expect(report.skipped).toBe(0);
    expect(report.diffs).toHaveLength(1);
    expect(report.diffs[0]?.id).toBe('fixtures/deliberate-diff.mmd');
    expect(() => assertMermaidMaxContract(report)).toThrow(/fixtures\/deliberate-diff\.mmd/);
  });

  it('fails and names the fixture when mermaid-max throws on a clean mermaid fixture', async () => {
    const { std } = deterministicPair();
    const throwingMax: ContractRenderer = {
      render() {
        return Promise.reject(new Error('simulated max crash'));
      },
    };
    const items = [{ id: 'fixtures/crashes-in-max.mmd', source: 'flowchart LR\n  A --> B\n' }];

    const report = await checkMermaidMaxContract(items, std, throwingMax, {
      id: RENDER_ID,
      now: DEFAULT_NOW,
    });

    expect(report.compared).toBe(1);
    expect(report.diffs).toHaveLength(1);
    expect(report.diffs[0]?.id).toBe('fixtures/crashes-in-max.mmd');
    expect(() => assertMermaidMaxContract(report)).toThrow(
      /fixtures\/crashes-in-max\.mmd.*simulated max crash/
    );
  });

  it('renders every warning-free e2e corpus fixture identically in mermaid and mermaid-max', async () => {
    const { std, max } = deterministicPair();
    const report = await checkMermaidMaxContract(
      corpusFromDir(join(REPO_ROOT, CORPUS_DIR), CORPUS_DIR),
      std,
      max,
      { id: RENDER_ID, now: DEFAULT_NOW }
    );

    expect(report.compared).toBeGreaterThan(2000);
    expect(report.skipped).toBeGreaterThan(0);
    assertMermaidMaxContract(report);
  }, 120_000);
});
