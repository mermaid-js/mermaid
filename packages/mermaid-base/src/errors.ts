import { MermaidError, nameInvisible, type RenderContext, type Warning } from '@mermaid-js/core';
import type { ConfigFragment } from '@mermaid-js/core/config';
import { asLimitError } from '@mermaid-js/core/limits';
import type { Plain } from './config-snapshot.ts';

/** Error message of `e`, whether it is an `Error` or another thrown value. */
export const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Any error as the API rejects with it: a `MermaidError`, LIMIT for a limit, else INTERNAL. */
export function toMermaidError(e: unknown): MermaidError {
  if (e instanceof MermaidError) return e;
  // A LimitError (source/output size, a stack overflow from deep nesting) is LIMIT; any other
  // RangeError (e.g. a NaN coordinate from the writer) is an internal error.
  const limit = asLimitError(e);
  if (limit) return new MermaidError('LIMIT', limit.message, { cause: limit });
  return new MermaidError('INTERNAL', why(e), { cause: e });
}

/** The error for a diagram type this mermaid has no package for. */
export function unsupportedDiagram(type: string): MermaidError {
  return new MermaidError(
    'UNSUPPORTED_DIAGRAM',
    `Diagram type "${type}" is not supported by this version of mermaid.`
  );
}

/**
 * Defined as `true` by builds that only ever run in a browser: the CDN build and the bench's
 * size build, which measures it. Unbundled code (tsc output, tests) sees it as undefined.
 */
declare const __MERMAID_BROWSER__: boolean | undefined;

/**
 * What to do when no detector knows the text (D585, D590): installing a plugin does not enable
 * it, so the text may be a plugin's that the app never registered. Node also gets
 * `@mermaid-js/plugin-autoload`, which reads `node_modules` and so is Node-only (D589). The npm
 * build serves Node and browsers alike, so it asks at run time; a browser build compiles the
 * Node clause out, which keeps the CDN core within its budget (R-PERF-8).
 */
export function unregisteredPluginHint(): string {
  const node =
    !(typeof __MERMAID_BROWSER__ !== 'undefined' && __MERMAID_BROWSER__ === true) &&
    (globalThis as { process?: { versions?: { node?: unknown } } }).process?.versions?.node;
  return `
To use a plugin's diagram, register it with registerPlugins${node ? ' or @mermaid-js/plugin-autoload' : ''}.`;
}

const WARNING_KEYS = ['path', 'source', 'feature', 'shapes', 'astIds'] as const;

/**
 * The package a warning of core's is about, which core never names (D153, as D173), while no
 * registered fragment declares the key that package owns (its own fragment, or any that takes
 * the key): `@mermaid-js/plugin-hand-drawn` for `LOOK_REMOVED`, `@mermaid-js/plugin-html-labels`
 * for a removed `htmlLabels` key (D700), and `@mermaid-js/mermaid-max` for missing HTML labels,
 * math or icons (#1719).
 */
function hint(w: Warning, fragments: readonly ConfigFragment[], registered?: boolean): string {
  if (w.code.endsWith('_NOT_RENDERED'))
    return registered ? '' : ' Use @mermaid-js/mermaid-max or see the v13 migration guide.';
  const html = w.code === 'CONFIG_REMOVED_KEY' && w.path?.endsWith('htmlLabels');
  const key = html ? 'html' : w.code === 'LOOK_REMOVED' && 'handDrawn';
  return !key || fragments.some((f) => key in f.keys)
    ? ''
    : ` For ${html ? 'HTML labels' : key}, register @mermaid-js/plugin-${html ? 'html-labels' : 'hand-drawn'}.`;
}

/**
 * A deep copy of a warning with only the `Warning` keys (`range`, `related`, `shapes`, `astIds`
 * copied so callers cannot mutate cached analyses).
 */
export function cloneWarning(w: Warning): Warning {
  const out: Plain = { code: w.code, message: w.message };
  if (w.range !== undefined) out.range = { start: w.range.start, end: w.range.end };
  if (w.related !== undefined)
    out.related = w.related.map((r) => ({
      message: r.message,
      range: { start: r.range.start, end: r.range.end },
    }));
  for (const k of WARNING_KEYS) {
    const v = w[k];
    if (v !== undefined) out[k] = Array.isArray(v) ? [...(v as unknown[])] : v;
  }
  return out as unknown as Warning;
}

/**
 * A copy of a warning with only the `Warning` keys (text output adds `feature`, `shapes`, `astIds`),
 * the invisible characters in its message named, and the message ending with the package it is
 * about ({@link hint}).
 */
export const toWarning = (
  w: Warning,
  fragments: readonly ConfigFragment[],
  registered?: boolean
): Warning =>
  cloneWarning({ ...w, message: nameInvisible(w.message) + hint(w, fragments, registered) });

/** A draw's context as the API builds it: the render's inline spans are always there. */
export type DrawContext = RenderContext & Required<Pick<RenderContext, 'inline'>>;
