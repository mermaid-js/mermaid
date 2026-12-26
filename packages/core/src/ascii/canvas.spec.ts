import { describe, expect, it } from 'vitest';
import { Canvas, CellBudget, checkCellWork } from './canvas.ts';

it('rejects a negative work count even with an unlimited budget', () => {
  expect(() => checkCellWork(-1, Infinity)).toThrow(
    expect.objectContaining({ limit: 'maxLayoutWork', found: -1 })
  );
  expect(() => checkCellWork(0, 0)).not.toThrow();
});

it('requires each shared reservation to be a non-negative whole number', () => {
  const budget = new CellBudget(4);
  budget.reserve(3);
  for (const cells of [-1, 0.5]) {
    expect(() => budget.reserve(cells)).toThrow(
      expect.objectContaining({ limit: 'maxLayoutWork' })
    );
  }
  budget.reserve(1);
});

describe('Canvas', () => {
  it('starts blank at the given size and trims trailing spaces', () => {
    const canvas = new Canvas(4, 2);
    expect([canvas.columns, canvas.rows]).toEqual([4, 2]);
    expect(canvas.toString()).toBe('\n');
    canvas.set(1, 0, 'a');
    expect(canvas.toString()).toBe(' a\n');
  });

  it('grows on write and ignores cells left of or above the origin', () => {
    const canvas = new Canvas();
    canvas.set(3, 1, 'x');
    canvas.set(-1, 0, 'y');
    canvas.set(0, -1, 'z');
    expect([canvas.columns, canvas.rows]).toEqual([4, 2]);
    expect(canvas.toString()).toBe('\n   x');
    expect(canvas.get(9, 9)).toBe(' ');
  });

  it('ignores non-integer coordinates before growing or indexing a row', () => {
    const canvas = new Canvas(1, 1);
    canvas.set(0, 0, 'a');
    for (const index of [0.5, Number.NaN, Infinity, '0' as unknown as number]) {
      canvas.set(index, 0, 'x');
      canvas.set(0, index, 'y');
      expect(canvas.get(index, 0)).toBe(' ');
      expect(canvas.get(0, index)).toBe(' ');
    }
    expect([canvas.columns, canvas.rows, canvas.toString()]).toEqual([1, 1, 'a']);
  });

  it('checks both current dimensions before growing on a write', () => {
    const canvas = new Canvas(3, 2, undefined, 6);
    expect(() => canvas.set(0, 2, 'x')).toThrow();
    expect(() => canvas.set(3, 0, 'x')).toThrow();
    expect([canvas.columns, canvas.rows]).toEqual([3, 2]);
  });

  it('charges at least one unit of work for each allocated row', () => {
    const canvas = new Canvas(0, 3, undefined, 3);
    expect([canvas.columns, canvas.rows]).toEqual([0, 3]);
    expect(canvas.toString()).toBe('\n\n');
    expect(() => new Canvas(0, 4, undefined, 3)).toThrow(
      expect.objectContaining({ limit: 'maxLayoutWork', found: 4, max: 3 })
    );
  });

  it('gives a wide grapheme a continuation cell', () => {
    const canvas = new Canvas();
    canvas.set(0, 0, '漢', 2);
    canvas.set(2, 0, '|');
    expect(canvas.get(0, 0)).toBe('漢');
    expect(canvas.get(1, 0)).toBe('');
    expect(canvas.columns).toBe(3);
    expect(canvas.toString()).toBe('漢|');
  });

  it('retains a zero-width label break at the first visible column', () => {
    const marks: [number, number, number][] = [];
    const owners = new Canvas(0, 0, (x, y, width) => marks.push([x, y, width])).ownership!;
    owners.mark(1, 0, 0);
    owners.mark(2, 0, 0);
    owners.finish(2, 0, []);
    expect(marks).toEqual([[0, 0, 0]]);
  });

  it('clears the owner wherever overwriting part of a wide glyph blanks another cell', () => {
    for (const x of [0, 1]) {
      const roles = new Map<number, string | undefined>();
      const canvas = new Canvas(0, 0, (left, _y, width, owner) => {
        for (let i = left; i < left + width; i++) roles.set(i, owner.role);
      });
      const owners = canvas.ownership!;
      owners.owner = { role: 'label' };
      canvas.set(0, 0, '漢', 2);
      owners.owner = { role: 'connector' };
      canvas.set(x, 0, '│');
      owners.finish(0, 0, []);
      expect(roles.get(x)).toBe('connector');
      expect(roles.get(1 - x)).toBeUndefined();
    }
  });

  it('blanks a wide grapheme partly overwritten', () => {
    const left = new Canvas();
    left.set(0, 0, '漢', 2);
    left.set(1, 0, '│');
    expect(left.toString()).toBe(' │');

    const right = new Canvas();
    right.set(1, 0, '漢', 2);
    right.set(0, 0, '字', 2);
    expect(right.toString()).toBe('字');
    expect(right.get(2, 0)).toBe(' ');
  });

  it('merges line glyphs on draw and overwrites on set', () => {
    const canvas = new Canvas();
    canvas.draw(0, 0, '─');
    canvas.draw(0, 0, '│');
    canvas.set(1, 0, '─');
    canvas.set(1, 0, '│');
    expect(canvas.toString()).toBe('┼│');
  });

  it('keeps trailing ideographic spaces, which are not padding', () => {
    const canvas = new Canvas(6, 1);
    canvas.set(0, 0, '　', 2);
    expect(canvas.toString()).toBe('　');
  });
});
