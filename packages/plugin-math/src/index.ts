/**
 * The math extension plugin, `@mermaid-js/plugin-math` (D175, D178, R-API-2): TeX between `$$`
 * delimiters in a label is typeset by MathJax into plain `<path>` glyphs, drawn as an inline
 * box (D177).
 *
 * This entry is tiny. It claims the `$$` delimiter and declares one resource, `math "tex"`.
 * `prepare()` asks for that resource only when a label in the parsed diagram has a `$$…$$` pair,
 * and only then imports the engine (`./engine.ts`, MathJax and its TeX font), so a page without
 * math never downloads MathJax. `renderSync` before the engine has loaded throws
 * `NotLoadedError` naming it; with `placeholders` it draws the TeX as written, with a warning.
 * TeX that does not parse is also drawn as written, with one `MATH_ERROR` warning.
 *
 * Text output (`format: 'ascii'`) draws no inline boxes, so it never asks for the engine (D179).
 */
import {
  someString,
  type ExtensionPlugin,
  type Resource,
  type ResourceRequest,
} from '@mermaid-js/core';
import type { ParseOutput } from '@mermaid-js/core/parser-kit';
import type { InlineProvider, InlineRequest } from '@mermaid-js/core/text';
import { Style } from '@mermaid-js/core/text/runtime';
import type * as EngineModule from './engine.ts';

type Engine = typeof EngineModule;

/** The resource this plugin loads: the MathJax engine. */
const TEX: Resource = { kind: 'math', name: 'tex' };

// Kept module state, lazy-load handle: the engine module once imported, the same for every render.
let engine: Engine | undefined;
// Kept module state, lazy-load handle: the pending import, so the engine downloads once.
let loading: Promise<void> | undefined;

function load(): Promise<void> {
  loading ??= import('./engine.ts').then(
    (e) => {
      engine = e;
    },
    (error: unknown) => {
      loading = undefined; // a failed download may be retried
      throw error;
    }
  );
  return loading;
}

function hasPair(text: string): boolean {
  const at = text.indexOf('$$');
  return at >= 0 && text.includes('$$', at + 2);
}

/** Per parse (the API caches it with the analysis), so `renderSync` does not walk it again. */
const withMath = new WeakMap<object, boolean>();

/**
 * Whether a label of the parsed diagram has a `$$…$$` pair (D178). The diagram's own label
 * list when its plugin gives one; otherwise any string the parse holds (a tooltip or URL too).
 */
function needsMath(parse: ParseOutput<unknown>, request: ResourceRequest): boolean {
  let found = withMath.get(parse);
  if (found === undefined) {
    // The parse is lean when nothing of the render reads the AST: its model holds the labels.
    found = request.labels ? request.labels().some(hasPair) : someString(parse.model, hasPair);
    withMath.set(parse, found);
  }
  return found;
}

/** Width in px of characters the TeX font lacks, in the label's font (MathJax draws them as text). */
function measureWith(request: InlineRequest) {
  return (text: string, italic: boolean, bold: boolean): number =>
    request.measurer.width(
      text,
      bold ? { ...request.font, weight: Math.max(request.font.weight, 700) } : request.font,
      (bold ? Style.Bold : 0) | (italic ? Style.Italic : 0)
    );
}

const provider: InlineProvider = {
  open: '$$',
  close: '$$',
  box(tex, request) {
    if (!engine) {
      // A render drawn with placeholders for the engine has warned PLACEHOLDER for it already
      // (D655); otherwise this is label text the parse does not hold, so prepare() could not
      // know to load the engine.
      if (!request.standIns.some((r) => r.kind === TEX.kind && r.name === TEX.name))
        request.warn({
          code: 'MATH_NOT_RENDERED',
          message:
            'Math ($$…$$) is not rendered: the math engine has not loaded, so the TeX is shown as written. Call prepare() or preload({ math: true }) first.',
        });
      return undefined;
    }
    try {
      return engine.typeset(tex, {
        ex: request.ex,
        em: request.font.size,
        measure: measureWith(request),
      });
    } catch (error) {
      if (!(error instanceof engine.MathError)) throw error;
      request.warn({
        code: 'MATH_ERROR',
        message: `$$${tex}$$ is not valid TeX (${error.message}): it is shown as written.`,
      });
      return undefined;
    }
  },
};

/** The math extension: register it with `registerPlugins([math])`. */
export const math: ExtensionPlugin = {
  kind: 'extension',
  id: 'math',
  inline: [provider],
  resources: {
    provides: [TEX],
    missing(parse, request) {
      return request.format === 'svg' && engine === undefined && needsMath(parse, request)
        ? [TEX]
        : [];
    },
    load,
  },
};

export default math;
