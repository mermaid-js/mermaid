import { describe, expect, it } from 'vitest';
import { enableFoldKeys, focusedFold, focusFold } from './foldKeyboard.js';
import type { FoldElement, FoldKeyEvent } from './foldKeyboard.js';

interface FakeRow extends FoldElement {
  readonly clicks: number;
  readonly focused: boolean;
  press(key: string): { prevented: boolean };
}

const row = (path: string, { bound = true, folded = false } = {}): FakeRow => {
  const attributes = new Map<string, string>([['data-id', path]]);
  const keydown: ((event: FoldKeyEvent) => void)[] = [];
  const state = { clicks: 0, focused: false };
  return {
    style: { cursor: bound ? 'pointer' : '' },
    getAttribute: (name) => attributes.get(name) ?? null,
    setAttribute: (name, value) => void attributes.set(name, value),
    querySelector: (selector) => (selector === '.json-collapsed' && folded ? {} : null),
    addEventListener: (_type, listener) => void keydown.push(listener),
    dispatchEvent: (event) => {
      if (event.type === 'click') {
        state.clicks++;
      }
      return true;
    },
    focus: () => void (state.focused = true),
    get clicks() {
      return state.clicks;
    },
    get focused() {
      return state.focused;
    },
    press(key) {
      const result = { prevented: false };
      for (const listener of keydown) {
        listener({ key, preventDefault: () => void (result.prevented = true) });
      }
      return result;
    },
  };
};

const rootOf = (...rows: FakeRow[]) => ({ querySelectorAll: () => rows });

describe('enableFoldKeys', () => {
  it('makes a fold toggle a focusable button that says whether it is open', () => {
    const open = row('runtime');
    const closed = row('plugins', { folded: true });
    enableFoldKeys(rootOf(open, closed));
    expect(open.getAttribute('tabindex')).toBe('0');
    expect(open.getAttribute('role')).toBe('button');
    expect(open.getAttribute('aria-expanded')).toBe('true');
    expect(closed.getAttribute('aria-expanded')).toBe('false');
  });

  it('toggles on Enter and on Space, and keeps Space from scrolling', () => {
    const target = row('runtime');
    enableFoldKeys(rootOf(target));
    expect(target.press('Enter').prevented).toBe(true);
    expect(target.press(' ').prevented).toBe(true);
    expect(target.clicks).toBe(2);
  });

  it('leaves other keys alone', () => {
    const target = row('runtime');
    enableFoldKeys(rootOf(target));
    expect(target.press('Tab').prevented).toBe(false);
    expect(target.clicks).toBe(0);
  });

  it('skips rows the plugin did not bind', () => {
    const plain = row('name', { bound: false });
    enableFoldKeys(rootOf(plain));
    expect(plain.getAttribute('tabindex')).toBeNull();
    expect(plain.press('Enter').prevented).toBe(false);
  });
});

describe('focus across a redraw', () => {
  it('names the focused toggle and focuses the one with the same path afterwards', () => {
    const before = row('a.b');
    expect(focusedFold(rootOf(row('a'), before), before)).toBe('a.b');
    expect(focusedFold(rootOf(before), {})).toBeUndefined();

    const other = row('a');
    const after = row('a.b', { folded: true });
    focusFold(rootOf(other, after), 'a.b');
    expect(after.focused).toBe(true);
    expect(other.focused).toBe(false);
  });

  it('binds a toggle once, however often the diagram is bound again', () => {
    const first = row('a.b');
    const root = { querySelectorAll: () => [first] };
    enableFoldKeys(root);
    enableFoldKeys(root);
    first.press('Enter');
    expect(first.clicks).toBe(1);
  });
});
