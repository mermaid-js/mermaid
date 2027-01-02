import { beforeAll, describe, it, expect } from 'vitest';
import { Diagram } from '../../../../Diagram.js';
import { addDiagrams } from '../../../../diagram-api/diagram-orchestration.js';
import type { LayoutData, Node } from '../../../types.js';
import { prepareLayoutForSwimlanes } from '../helpers.js';
import { runSwimlaneLayoutCore } from '../layoutCore.js';

// Parse real swimlane source and run the layout core with fixed node sizes,
// the same hand-off `ddlt/backends.ts` uses (minus captured DOM sizes).
async function layoutFromSource(source: string): Promise<LayoutData> {
  const diagram = await Diagram.fromText(source);
  const layout = (diagram.db as { getData: () => LayoutData }).getData();
  (layout as LayoutData & { direction?: string }).direction = (
    diagram.db as { getDirection?: () => string }
  ).getDirection?.();
  layout.config = { flowchart: { nodeSpacing: 40, rankSpacing: 100 } } as LayoutData['config'];
  for (const node of layout.nodes) {
    if (!node.isGroup) {
      node.width = 80;
      node.height = 40;
    }
  }
  prepareLayoutForSwimlanes(layout);
  runSwimlaneLayoutCore(layout);
  return layout;
}

function nodeById(layout: LayoutData, id: string): Node {
  const node = layout.nodes.find((entry) => entry.id === id);
  expect(node, `expected node ${id}`).toBeDefined();
  return node!;
}

const leftOf = (node: Node): number => (node.x ?? 0) - (node.width ?? 0) / 2;
const rightOf = (node: Node): number => (node.x ?? 0) + (node.width ?? 0) / 2;
const topOf = (node: Node): number => (node.y ?? 0) - (node.height ?? 0) / 2;
const bottomOf = (node: Node): number => (node.y ?? 0) + (node.height ?? 0) / 2;

const ISSUE_SAMPLE = `swimlane-beta TB
  subgraph L1[Legal]
    subgraph Inner[Review]
    end
  end
  subgraph L2[Sales]
    A
  end
  subgraph L3[Warehouse]
    C
  end
  A --> C`;

describe('Swimlanes - empty nested subgraph in a lane (#8781)', () => {
  beforeAll(() => {
    addDiagrams();
  });

  it('TB: a lane whose only child is an empty nested subgraph keeps declared order and contains it', async () => {
    const layout = await layoutFromSource(ISSUE_SAMPLE);
    const legal = nodeById(layout, 'L1');
    const review = nodeById(layout, 'Inner');
    const sales = nodeById(layout, 'L2');
    const warehouse = nodeById(layout, 'L3');

    expect(leftOf(legal)).toBeLessThan(leftOf(sales));
    expect(leftOf(sales)).toBeLessThan(leftOf(warehouse));
    expect(rightOf(legal)).toBeLessThanOrEqual(leftOf(sales) + 0.5);
    expect(rightOf(sales)).toBeLessThanOrEqual(leftOf(warehouse) + 0.5);

    expect(legal.width ?? 0).toBeGreaterThanOrEqual(72);
    expect(leftOf(review)).toBeGreaterThanOrEqual(leftOf(legal) - 0.5);
    expect(rightOf(review)).toBeLessThanOrEqual(rightOf(legal) + 0.5);
    expect(topOf(review)).toBeGreaterThanOrEqual(topOf(legal) - 0.5);
    expect(bottomOf(review)).toBeLessThanOrEqual(bottomOf(legal) + 0.5);
  });

  it('BT: a lane whose only child is an empty nested subgraph keeps declared order and contains it', async () => {
    const layout = await layoutFromSource(
      ISSUE_SAMPLE.replace('swimlane-beta TB', 'swimlane-beta BT')
    );
    const legal = nodeById(layout, 'L1');
    const review = nodeById(layout, 'Inner');
    const sales = nodeById(layout, 'L2');
    const warehouse = nodeById(layout, 'L3');

    expect(leftOf(legal)).toBeLessThan(leftOf(sales));
    expect(leftOf(sales)).toBeLessThan(leftOf(warehouse));
    expect(rightOf(legal)).toBeLessThanOrEqual(leftOf(sales) + 0.5);

    expect(legal.width ?? 0).toBeGreaterThanOrEqual(72);
    expect(leftOf(review)).toBeGreaterThanOrEqual(leftOf(legal) - 0.5);
    expect(rightOf(review)).toBeLessThanOrEqual(rightOf(legal) + 0.5);
    expect(topOf(review)).toBeGreaterThanOrEqual(topOf(legal) - 0.5);
    expect(bottomOf(review)).toBeLessThanOrEqual(bottomOf(legal) + 0.5);
  });

  it('TB: declaring the empty-nested lane last still keeps it last', async () => {
    const layout = await layoutFromSource(`swimlane-beta TB
  subgraph L2[Sales]
    A
  end
  subgraph L3[Warehouse]
    C
  end
  subgraph L1[Legal]
    subgraph Inner[Review]
    end
  end
  A --> C`);
    const legal = nodeById(layout, 'L1');
    const review = nodeById(layout, 'Inner');
    const sales = nodeById(layout, 'L2');
    const warehouse = nodeById(layout, 'L3');

    expect(leftOf(sales)).toBeLessThan(leftOf(warehouse));
    expect(leftOf(warehouse)).toBeLessThan(leftOf(legal));
    expect(rightOf(warehouse)).toBeLessThanOrEqual(leftOf(legal) + 0.5);
    expect(leftOf(review)).toBeGreaterThanOrEqual(leftOf(legal) - 0.5);
    expect(rightOf(review)).toBeLessThanOrEqual(rightOf(legal) + 0.5);
  });

  it('TB: an empty nested subgraph beside a real node stays inside the lane', async () => {
    const layout = await layoutFromSource(`swimlane-beta TB
  subgraph L1[Legal]
    subgraph Inner[Review]
    end
    A
  end
  subgraph L2[Warehouse]
    C
  end
  A --> C`);
    const legal = nodeById(layout, 'L1');
    const review = nodeById(layout, 'Inner');
    const nodeA = nodeById(layout, 'A');

    expect(leftOf(nodeA)).toBeGreaterThanOrEqual(leftOf(legal) - 0.5);
    expect(rightOf(nodeA)).toBeLessThanOrEqual(rightOf(legal) + 0.5);
    expect(leftOf(review)).toBeGreaterThanOrEqual(leftOf(legal) - 0.5);
    expect(rightOf(review)).toBeLessThanOrEqual(rightOf(legal) + 0.5);
    expect(topOf(review)).toBeGreaterThanOrEqual(topOf(legal) - 0.5);
    expect(bottomOf(review)).toBeLessThanOrEqual(bottomOf(legal) + 0.5);
  });
});
