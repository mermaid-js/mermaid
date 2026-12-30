import { expect, it, vi } from 'vitest';
import { d3Sankey, type D3SankeyOptions } from './d3-sankey.ts';
import { D3_SANKEY } from './metrics.ts';

const options: D3SankeyOptions = {
  ...D3_SANKEY,
  nodeWidth: 10,
  nodePadding: 27,
  align: 'justify',
  x0: 0,
  y0: 0,
  x1: 800,
  y1: 500,
};

it('sorts the two endpoint lists equally often with two or twenty parallel links', () => {
  function sortCounts(count: number): number[] {
    const links = Array.from({ length: count }, (_, i) => ({ source: 0, target: 1, flow: i + 1 }));
    const sort = vi.spyOn(Array.prototype, 'sort');
    try {
      const { nodes } = d3Sankey(2, links, options);
      return [nodes[0]!.sourceLinks, nodes[1]!.targetLinks].map(
        (list) => sort.mock.contexts.filter((array) => array === list).length
      );
    } finally {
      sort.mockRestore();
    }
  }

  expect(sortCounts(20)).toEqual(sortCounts(2));
});

// At zero height all nodes tie, so d3's index tie-break keeps links 0 and 3
// apart in both lists. At full height the nodes move and the links regroup.
it.each([
  { height: 0, outgoing: [0, 1, 3], incoming: [0, 2, 3] },
  { height: 500, outgoing: [0, 3, 1], incoming: [2, 0, 3] },
])('keeps d3 link order at height $height', ({ height, outgoing, incoming }) => {
  const links = [
    { source: 0, target: 2, flow: 1 },
    { source: 0, target: 3, flow: 7 },
    { source: 1, target: 2, flow: 7 },
    { source: 0, target: 2, flow: 4 },
  ];
  const { nodes } = d3Sankey(4, links, { ...options, y1: height });
  expect(nodes[0]!.sourceLinks.map((link) => link.index)).toEqual(outgoing);
  expect(nodes[2]!.targetLinks.map((link) => link.index)).toEqual(incoming);
});
