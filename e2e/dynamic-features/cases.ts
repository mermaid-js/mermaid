/**
 * The `securityLevel` matrix of mermaid-js/mermaid-v13#1636, section 3: each level against each
 * input that the level decides on. Every pair runs in v12 and in v13 and the two observations
 * are compared (`security-level.spec.ts`).
 *
 * v13 knows three levels, `strict` (the default), `loose` and `stricter` (D854). v12's
 * `antiscript` and `sandbox`, and any unknown value, are treated as `strict` with a
 * `SECURITY_LEVEL` warning. `stricter` has no v12 counterpart, so it runs in v13 only, against
 * the observation written here.
 */
import type { SeenLink } from './observe.ts';

/** A level as the scenario sets it; `undefined` leaves `securityLevel` unset. */
export interface Level {
  readonly id: string;
  readonly value: string | undefined;
  /** The v13 level it resolves to, and whether resolving it warns `SECURITY_LEVEL`. */
  readonly v13: 'strict' | 'loose' | 'stricter';
  readonly warns: boolean;
}

export const LEVELS: readonly Level[] = [
  { id: 'unset', value: undefined, v13: 'strict', warns: false },
  { id: 'strict', value: 'strict', v13: 'strict', warns: false },
  { id: 'loose', value: 'loose', v13: 'loose', warns: false },
  { id: 'antiscript', value: 'antiscript', v13: 'strict', warns: true },
  { id: 'sandbox', value: 'sandbox', v13: 'strict', warns: true },
  { id: 'unknown', value: 'bogus', v13: 'strict', warns: true },
];

/** v13 only: no v12 level to compare with. */
export const STRICTER: Level = { id: 'stricter', value: 'stricter', v13: 'stricter', warns: false };

/** One diagram whose result depends on the level. */
export interface Input {
  readonly id: string;
  readonly title: string;
  readonly text: string;
  /**
   * What v13's `stricter` must give for it. Only the fields named are checked; the rest of the
   * observation is reported.
   */
  readonly stricter: {
    readonly links?: readonly SeenLink[];
    readonly calls?: readonly (readonly string[])[];
    readonly scriptRan?: boolean;
  };
}

const flow = (...lines: string[]) =>
  ['flowchart LR', '  A --> B', ...lines.map((l) => `  ${l}`)].join('\n');

export const INPUTS: readonly Input[] = [
  {
    id: 'link-https',
    title: 'An `https` link: `click A "https://example.com/a"`',
    text: flow('click A "https://example.com/a"'),
    stricter: { links: [] },
  },
  {
    id: 'link-target',
    title: 'A link with a target: `click A "https://example.com/a" _blank`',
    text: flow('click A "https://example.com/a" _blank'),
    stricter: { links: [] },
  },
  {
    id: 'link-mailto',
    title: 'A `mailto:` link',
    text: flow('click A "mailto:someone@example.com"'),
    stricter: { links: [] },
  },
  {
    id: 'link-relative',
    title: 'A relative link: `click A "./page.html"`',
    text: flow('click A "./page.html"'),
    stricter: { links: [{ label: 'A', href: './page.html', target: null }] },
  },
  {
    id: 'link-javascript',
    title: 'A `javascript:` link',
    text: flow('click A "javascript:window.pwned=true"'),
    stricter: { links: [], scriptRan: false },
  },
  {
    id: 'link-data',
    title: 'A `data:` link',
    text: flow('click A "data:text/html,hello"'),
    stricter: { links: [] },
  },
  {
    id: 'callbacks',
    title: 'Click callbacks: `click A cb` and `click B call fn(1, "two")`',
    text: flow('click A cb', 'click B call fn(1, "two")'),
    stricter: { calls: [] },
  },
  {
    id: 'label-hostile',
    title: 'A label with an `onerror` handler and bold text',
    text: ['flowchart LR', '  A["<img src=x onerror=window.pwned=true> <b>bold</b>"] --> B'].join(
      '\n'
    ),
    stricter: { scriptRan: false },
  },
];

/** A difference v13 makes on purpose: its reason and the decision or requirement behind it. */
export interface Intended {
  readonly reason: string;
  readonly ref: string;
}

/** v12 levels that v13 treats as `strict`, with a `SECURITY_LEVEL` warning (D854). */
const RETIRED: Readonly<Record<string, Intended>> = {
  sandbox: {
    reason:
      'v12 draws the diagram into a sandboxed `<iframe>`, where links lead to `_top` and nothing ' +
      'binds. v13 has no sandbox level: it draws inline as `strict` and warns `SECURITY_LEVEL`.',
    ref: 'D854',
  },
  unknown: {
    reason:
      'v12 takes an unknown level as none of its own: it shows label HTML as text (`<p>A</p>`) ' +
      'and drops HTML from labels. v13 treats an unknown level as `strict` and warns ' +
      '`SECURITY_LEVEL`.',
    ref: 'D854',
  },
};

/** Levels whose links v12 passes through DOMPurify, which drops `target`. */
const SANITIZED = new Set(['unset', 'strict', 'antiscript', 'unknown']);

/** The intended difference for one pair, if any. */
export function intended(level: Level, input: Input): Intended | undefined {
  const retired = RETIRED[level.id];
  if (retired) return retired;
  if (level.id === 'loose' && (input.id === 'link-javascript' || input.id === 'link-data'))
    return {
      reason:
        'v12 `loose` keeps any URL, `javascript:` and `data:` included. v13 `loose` checks links ' +
        'as `strict` does (http, https, mailto and relative only), refuses these with ' +
        '`URL_REFUSED`, and only turns on callbacks and interactive widgets.',
      ref: 'D854, R-SEC-4',
    };
  if (input.id === 'link-target' && SANITIZED.has(level.id))
    return {
      reason:
        "v12 sets the link's `target`, then its sanitizer outside `loose` removes the attribute, " +
        'so the link opens in the same tab. v13 keeps the target the diagram names, at every ' +
        'level, with `rel="noopener noreferrer"` on `_blank`.',
      ref: 'D62, R-SVG-4',
    };
  return undefined;
}
