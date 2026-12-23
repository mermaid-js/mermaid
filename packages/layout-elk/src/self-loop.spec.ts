// mermaid-js/mermaid#8869: ELK's network-simplex node placer throws "NEdge must have a source and
// target NNode specified" for a self-loop on a node with `nodeFlexibility` set, which every
// group had: a self-transition on a composite state failed to render under NETWORK_SIMPLEX.
import { describe, expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import elkLayouts from './index.ts';

const diagram = (elk: string) =>
  [
    '---',
    'config:',
    '  layout: elk',
    '  elk:',
    `    ${elk}`,
    '---',
    'stateDiagram-v2',
    '  [*] --> A',
    '  state A {',
    '    [*] --> x',
    '    x --> y',
    '  }',
    '  A --> A',
  ].join('\n');

describe('a self-transition on a composite state', () => {
  it.each([
    'nodePlacementStrategy: NETWORK_SIMPLEX',
    'preset: depthFirst',
    'preset: modelOrder',
    'preset: default',
  ])('renders with %s', async (elk) => {
    const m = createMermaid();
    m.registerLayoutLoaders(elkLayouts);
    const { svg } = await m.render('d', diagram(elk));
    expect(svg).toContain('<svg');
    expect([...svg.matchAll(/<g class="transition /g)].length).toBe(4);
  });
});
