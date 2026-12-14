import { expect, it, vi } from 'vitest';
import { drawOwnedText } from '@mermaid-js/shared/ascii/labels';
import { LegendRows } from './legend.ts';

it('allocates each legend row to its own width and preserves its absolute style offset', () => {
  const mark = vi.fn();
  const legend = new LegendRows(4, mark);
  const label = { role: 'label' } as const;
  drawOwnedText(legend.row(4), 0, 0, 'First component', label);
  drawOwnedText(legend.row(5), 0, 0, '短', label);
  expect(legend.row(4).columns).toBe(15);
  expect(legend.row(5).columns).toBe(2);
  expect(legend.toString()).toBe('First component\n短');
  expect(mark).toHaveBeenCalledWith(0, 5, 2, label);
});
