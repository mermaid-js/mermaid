/**
 * Keyboard access to the fold toggle of JSON and YAML diagrams.
 *
 * `@mermaid-js/plugin-interactions` binds the toggle to a click only, so a reader without a
 * mouse cannot fold a row. Until the plugin does this itself, the docs site adds what is
 * missing after each draw: a tab stop, the button role, the expanded state, and Enter and
 * Space as a click (#9309).
 *
 * The plugin decides what is foldable and marks it with `cursor: pointer`; this reads that
 * mark instead of repeating the plugin's rules.
 */

/** The part of an element this needs, so that the spec can run without a DOM. */
export interface FoldElement {
  readonly style?: { cursor?: string };
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  querySelector(selector: string): unknown;
  addEventListener(type: 'keydown', listener: (event: FoldKeyEvent) => void): void;
  dispatchEvent(event: Event): boolean;
  focus?(): void;
}

export interface FoldKeyEvent {
  readonly key: string;
  preventDefault(): void;
}

interface FoldRoot {
  querySelectorAll(selector: string): Iterable<FoldElement>;
}

const FOLDABLE = 'g.json-row[data-id], g.json-box[data-id]';

const foldTargets = (root: FoldRoot): FoldElement[] =>
  [...root.querySelectorAll(FOLDABLE)].filter((el) => el.style?.cursor === 'pointer');

/** Makes every fold toggle the plugin bound under `root` reachable and usable by keyboard. */
export const enableFoldKeys = (root: FoldRoot): void => {
  for (const el of foldTargets(root)) {
    el.setAttribute('aria-expanded', String(el.querySelector('.json-collapsed') === null));
    // A diagram can be bound again without being drawn again: one listener for each toggle.
    if (el.getAttribute('role') === 'button') {
      continue;
    }
    el.setAttribute('tabindex', '0');
    el.setAttribute('role', 'button');
    el.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') {
        return;
      }
      // Space would scroll the page.
      event.preventDefault();
      el.dispatchEvent(new Event('click', { bubbles: true }));
    });
  }
};

/** The path of the fold toggle that has the focus, if one has. */
export const focusedFold = (root: FoldRoot, active: unknown): string | undefined =>
  foldTargets(root)
    .find((el) => el === active)
    ?.getAttribute('data-id') ?? undefined;

/**
 * Puts the focus back on the toggle of `path`. A fold draws the diagram again, which
 * replaces the element that had the focus.
 */
export const focusFold = (root: FoldRoot, path: string): void => {
  foldTargets(root)
    .find((el) => el.getAttribute('data-id') === path)
    ?.focus?.();
};
