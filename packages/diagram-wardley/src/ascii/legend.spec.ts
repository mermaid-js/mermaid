import { expect, it, vi } from 'vitest';
import { Canvas, CellBudget } from '@mermaid-js/core/ascii';
import { drawOwnedText } from '@mermaid-js/shared/ascii/labels';
import { LegendRows } from './legend.ts';

it('allocates each legend row to its own width and preserves its absolute style offset', () => {
  const mark = vi.fn();
  const legend = new LegendRows(4, mark, new CellBudget(17));
  const label = { role: 'label' } as const;
  drawOwnedText(legend.row(4), 0, 0, 'First component', label);
  drawOwnedText(legend.row(5), 0, 0, '短', label);
  expect(legend.row(4).columns).toBe(15);
  expect(legend.row(5).columns).toBe(2);
  expect(legend.toString()).toBe('First component\n短');
  expect(mark).toHaveBeenCalledWith(0, 5, 2, label);
});

it('shares the plot budget across legend rows and charges only new cells', () => {
  const budget = new CellBudget(6);
  const plot = new Canvas(2, 2, undefined, budget);
  const legend = new LegendRows(2, undefined, budget);
  legend.row(2).set(1, 0, 'a');
  plot.set(0, 0, 'b');
  expect(() => legend.row(3)).toThrow(
    expect.objectContaining({ limit: 'maxLayoutWork', found: 7 })
  );
  expect(() => plot.set(2, 0, 'c')).toThrow(
    expect.objectContaining({ limit: 'maxLayoutWork', found: 8 })
  );
  expect(legend.toString()).toBe(' a');
});
