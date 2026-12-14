import type { MermaidError } from '@mermaid-js/core';
import type { MermaidConfig } from '@mermaid-js/core/config';
import type { Prepared, RenderResult, SvgRenderOptions } from './api-types.ts';
import type { InitializeConfig } from './config-snapshot.ts';

/** v12's `RunOptions`, unchanged (R-COMPAT-5). */
export interface RunOptions {
  /** Elements to render. Default `".mermaid"` (which matches v12's `pre.mermaid`). */
  querySelector?: string;
  /** The elements to render; `querySelector` is ignored when set. */
  nodes?: ArrayLike<HTMLElement>;
  /** Called after each diagram is rendered, with its id. */
  postRenderCallback?: (id: string) => unknown;
  /** Resolve instead of rejecting when a diagram fails. Default `false`. */
  suppressErrors?: boolean;
}

export interface MountOptions {
  /** Prefix of the ids in the output. Default `mermaid-<n>`. */
  id?: string;
  /** Per-mount integrator config, merged over `initialize()`'s. */
  config?: InitializeConfig;
  /** Draw placeholders for missing resources instead of failing. */
  placeholders?: boolean;
  /**
   * Fit the drawing to a width (R-LAYOUT-5). `true` uses the element's content width and
   * re-renders when it changes; a number is a fixed width. Off by default, and without it a
   * resize never re-renders.
   */
  availableWidth?: boolean | number;
}

/** A mounted diagram: re-rendered on resize (with `availableWidth`) and after fonts load. */
export interface Mounted {
  readonly element: HTMLElement;
  /** The last successful render. */
  readonly result: RenderResult | undefined;
  /** The error of the last render, when it failed. */
  readonly error: MermaidError | undefined;
  /** Settles with the first render. */
  readonly ready: Promise<RenderResult>;
  /** Renders new text into the element. */
  update(text: string): Promise<RenderResult>;
  /** Stops listening for resizes and font loads. The element keeps its content. */
  destroy(): void;
}

/** What the adapter needs from its API object. SVG only (D86): it never asks for text. */
export interface DomHost {
  prepare(text: string, options?: SvgRenderOptions): Promise<Prepared>;
  renderSync(text: string, options?: SvgRenderOptions): RenderResult;
  /** The `initialize()` config, read at the start of each call. */
  siteConfig(): Readonly<MermaidConfig>;
  onParseError(error: MermaidError): void;
  /** Package version for the error image. */
  readonly version?: string;
}

/** ts-dedent as v12 used it: drops the indentation common to every line after the first. */
export function dedent(text: string): string {
  let out = text.replace(/\r?\n[\t ]*$/, '');
  const indents = out.match(/\n(?:[\t ]+|(?!\s).)/g);
  if (indents) {
    // Only blanks count: a line that starts with text has no indent (as ts-dedent, v12).
    const min = Math.min(
      ...indents.map((m) => m.length - 1 - m.slice(1).replace(/[\t ]/g, '').length)
    );
    out = out.replace(new RegExp(`\\n[\\t ]{${min}}`, 'g'), '\n');
  }
  return out.replace(/^\r?\n/, '');
}
