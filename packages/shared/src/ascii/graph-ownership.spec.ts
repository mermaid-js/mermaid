import { Canvas, RIGHT, unicode } from '@mermaid-js/core/ascii';
import { expect, it } from 'vitest';
import { drawMarkers } from './graph.ts';
import { clear } from './sequence.ts';
import { drawOwnedText } from './labels.ts';

it('clears a sequence cell and draws an unstyled marker after a colored connector', () => {
  const cells = new Map<number, object>();
  const canvas = new Canvas(3, 1, (x, _y, width, owner) => {
    for (let i = x; i < x + width; i++) cells.set(i, owner);
  });
  const owners = canvas.ownership!;
  owners.owner = { role: 'connector', style: { foreground: '#ff0000' } };
  canvas.set(0, 0, '─');
  canvas.set(1, 0, '─');
  clear(canvas, { x: 1, y: 0, width: 1, height: 1 });
  const layout = {
    width: 3,
    height: 1,
    direction: 'LR' as const,
    nodes: new Map(),
    edges: new Map(),
    groups: new Map(),
  };
  drawMarkers(
    canvas,
    unicode,
    [{ at: 'A', cell: { x: 2, y: 0 }, into: RIGHT }],
    layout,
    [],
    () => '►'
  );
  owners.finish(0, 0, []);
  expect(canvas.toString()).toBe('─ ►');
  expect([...cells.values()]).toEqual([
    { role: 'connector', style: { foreground: '#ff0000' } },
    {},
    { role: 'connector' },
  ]);
});

it('restores the previous cell owner after drawing text, including a failed draw', () => {
  const cells: string[] = [];
  const canvas = new Canvas(2, 1, (_x, _y, _width, owner) => cells.push(owner.role!), 2);
  const owners = canvas.ownership!;
  owners.owner = { role: 'connector' };
  drawOwnedText(canvas, 0, 0, 'A', { role: 'label' });
  expect(() => drawOwnedText(canvas, 2, 0, 'B', { role: 'series' })).toThrow();
  canvas.set(1, 0, '─');
  owners.finish(0, 0, []);
  expect(cells).toEqual(['label', 'connector']);
});
