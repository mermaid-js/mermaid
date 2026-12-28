import { describe, expect, it } from 'vitest';
import { layoutOrgChart } from './layout.ts';
import type { OrgChartNode } from './model.ts';

const options = {
  nodeWidth: 100,
  nodeHeight: 40,
  siblingGap: 20,
  levelGap: 30,
  staffGap: 16,
  staffRowGap: 10,
};

function node(
  label: string,
  children: readonly OrgChartNode[] = [],
  staffNodes: readonly OrgChartNode[] = []
): OrgChartNode {
  return { id: label, ast: `n:${label}`, label, kind: 'regular', children, staff: staffNodes };
}

function staff(label: string): OrgChartNode {
  return { ...node(label), kind: 'staff' };
}

describe('orgchart layout', () => {
  it('aligns reporting levels and alternates staff alongside the stem', () => {
    const root = node(
      'CEO',
      [
        node('Engineering', [node('Development')], [staff('Advisor')]),
        node('Sales', [node('Sales1')]),
      ],
      [staff('CFO'), staff('HR'), staff('Legal')]
    );
    const layout = layoutOrgChart(root, options);
    const byId = (id: string) => {
      const found = layout.nodes.find((entry) => entry.node.id === id);
      if (!found) throw new Error(`Missing node ${id}`);
      return found;
    };
    const ceo = byId('CEO');
    const engineering = byId('Engineering');
    const sales = byId('Sales');
    const centre = (entry: typeof ceo) => entry.x + entry.width / 2;
    expect(centre(ceo)).toBe((centre(engineering) + centre(sales)) / 2);
    expect(engineering.y).toBe(sales.y);
    expect(byId('Development').y).toBe(byId('Sales1').y);
    expect(byId('CFO').x + options.nodeWidth).toBeLessThan(centre(ceo));
    expect(byId('HR').x).toBeGreaterThan(centre(ceo));
    expect(byId('Legal').x).toBe(byId('CFO').x);
    expect(byId('Legal').y).toBeGreaterThan(byId('CFO').y);
    expect(byId('Legal').y + options.nodeHeight).toBeLessThan(engineering.y);
    for (const [i, a] of layout.nodes.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.x + a.width).toBeLessThanOrEqual(layout.width);
      expect(a.y + a.height).toBeLessThanOrEqual(layout.height);
      for (const b of layout.nodes.slice(i + 1)) {
        expect(
          a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
        ).toBe(false);
      }
    }
  });

  it('draws a stem for staff-only nodes and keeps segments orthogonal', () => {
    const layout = layoutOrgChart(node('CEO', [], [staff('Advisor')]), options);
    expect(layout.connectors.map((connector) => connector.kind).sort()).toEqual([
      'reporting',
      'staff',
    ]);
    for (const { segments } of layout.connectors) {
      for (const [x1, y1, x2, y2] of segments) {
        expect(x1 === x2 || y1 === y2).toBe(true);
      }
    }
  });

  it('keeps connectors out of boxes in uneven branches', () => {
    const root = node('Root', [
      node('A', [node('A1'), node('A2')], [staff('A staff')]),
      node('B', [node('B1', [node('B2')])], [staff('B staff 1'), staff('B staff 2')]),
      node('C'),
    ]);
    const layout = layoutOrgChart(root, options);
    for (const box of layout.nodes) {
      for (const connector of layout.connectors) {
        for (const [x1, y1, x2, y2] of connector.segments) {
          const crosses =
            x1 === x2
              ? x1 > box.x &&
                x1 < box.x + box.width &&
                Math.max(y1, y2) > box.y &&
                Math.min(y1, y2) < box.y + box.height
              : y1 > box.y &&
                y1 < box.y + box.height &&
                Math.max(x1, x2) > box.x &&
                Math.min(x1, x2) < box.x + box.width;
          expect(crosses, `connector through ${box.node.label}`).toBe(false);
        }
      }
    }
  });

  it('handles deep chains without recursion', () => {
    let root = node('last');
    for (let i = 0; i < 5000; i++) root = node(String(i), [root]);
    const layout = layoutOrgChart(root, options);
    expect(layout.nodes).toHaveLength(5001);
    expect(layout.width).toBe(options.nodeWidth);
    expect(layout.height).toBe(5000 * (options.nodeHeight + options.levelGap) + options.nodeHeight);
  });
});
