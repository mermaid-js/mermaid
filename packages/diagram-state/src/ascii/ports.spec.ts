import { expect, it } from 'vitest';
import { FramePorts } from './ports.ts';

it.each([
  ['top', { x: 4, y: 0 }, { x: 4, y: 1 }],
  ['bottom', { x: 4, y: 9 }, { x: 4, y: 8 }],
  ['left', { x: 0, y: 4 }, { x: 1, y: 4 }],
  ['right', { x: 9, y: 4 }, { x: 8, y: 4 }],
] as const)('compares a port on the %s border with the cell just outside', (side, outer, inner) => {
  const ports = new FramePorts();
  ports.add('enter', 'box', side, true, outer);
  ports.add('leave', 'box', side, false, inner);
  expect(ports.contacts().map((p) => p.edge)).toEqual(['enter', 'leave']);
});

it('reports both neighbours of an arrow on a vertical border in drawing order', () => {
  const ports = new FramePorts();
  ports.add('upper', 'box', 'left', false, { x: 1, y: 3 });
  ports.add('lower', 'box', 'left', false, { x: 1, y: 5 });
  ports.add('enter', 'box', 'left', true, { x: 0, y: 4 });
  expect(ports.contacts().map((p) => p.edge)).toEqual(['upper', 'lower', 'enter']);
});

it('allows a gap of one cell on either side', () => {
  const ports = new FramePorts();
  ports.add('left', 'box', 'top', false, { x: 2, y: 0 });
  ports.add('right', 'box', 'top', false, { x: 6, y: 0 });
  ports.add('enter', 'box', 'top', true, { x: 4, y: -1 });
  expect(ports.contacts()).toEqual([]);
});

it('keeps the same coordinate on other sides and other composites independent', () => {
  const ports = new FramePorts();
  ports.add('outer', 'box', 'top', true, { x: 4, y: 0 });
  ports.add('inner', 'nested', 'top', false, { x: 4, y: 4 });
  ports.add('bottom', 'box', 'bottom', false, { x: 4, y: 9 });
  expect(ports.contacts()).toEqual([]);
});

it.each([true, false])('allows neighbouring parallel ends (arriving: %s)', (arriving) => {
  const ports = new FramePorts();
  ports.add('first', 'box', 'bottom', arriving, { x: 6, y: 8 });
  ports.add('second', 'box', 'bottom', arriving, { x: 7, y: 8 });
  expect(ports.contacts()).toEqual([]);
});

it('does not confuse a self transition with two separate transitions', () => {
  const ports = new FramePorts();
  ports.add('loop', 'box', 'top', false, { x: 4, y: 0 });
  ports.add('loop', 'box', 'top', true, { x: 5, y: 0 });
  expect(ports.contacts()).toEqual([]);
});

it('keeps a different departure even when the loop uses the same slot', () => {
  const ports = new FramePorts();
  ports.add('leave', 'box', 'top', false, { x: 4, y: 1 });
  ports.add('loop', 'box', 'top', false, { x: 4, y: 0 });
  ports.add('loop', 'box', 'top', true, { x: 4, y: 0 });
  expect(ports.contacts().map((p) => p.edge)).toEqual(['leave', 'loop']);
});

it('includes each transition once alongside collisions already found by the router', () => {
  const ports = new FramePorts();
  ports.add('leave', 'box', 'top', false, { x: 5, y: 7 });
  ports.add('enter', 'box', 'top', true, { x: 5, y: 6 });
  ports.add('leave', 'other', 'bottom', true, { x: 1, y: 3 });
  ports.add('next', 'other', 'bottom', false, { x: 2, y: 2 });
  const unresolved = [{ edge: 'cross' }, { edge: 'enter' }];
  const warning = ports.warning(unresolved);
  expect(warning?.astIds).toEqual(['cross', 'enter', 'leave', 'next']);
  expect(warning?.message).toContain('No free lane for state transitions cross, enter;');
  expect(warning?.message).toContain('state transitions leave, enter, next appear to meet');
});

it('preserves the routing warning on its own when the border is clear', () => {
  const ports = new FramePorts();
  const warning = ports.warning([{ edge: 'cross' }]);
  expect(warning?.astIds).toEqual(['cross']);
  expect(warning?.message).toContain('No free lane for state transitions cross;');
  expect(warning?.message).not.toContain('composite border');
});

it('reports all transitions sharing a crowded slot without emitting one entry per pair', () => {
  const ports = new FramePorts();
  for (let i = 0; i < 1000; i++) {
    ports.add(`in${i}`, 'box', 'top', true, { x: 2, y: 0 });
    ports.add(`out${i}`, 'box', 'top', false, { x: 2, y: 1 });
  }
  const contacts = ports.contacts();
  expect(contacts).toHaveLength(2000);
  expect(new Set(contacts.map((p) => p.edge)).size).toBe(2000);
});
