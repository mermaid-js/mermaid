/**
 * The contract between the viewer shell (`../viewer.ts`) and its tabs. Each tab is one custom
 * element in its own file in this folder (`dev-tab-<name>` in `<name>.ts`), extending
 * `ViewerTabElement`. The shell imports every tab and renders each in its `sl-tab-panel`:
 *
 *     <dev-tab-editor .ctx=${ctx} .active=${tab === 'editor'}></dev-tab-editor>
 *
 * - `ctx` is a fresh immutable snapshot on every shell update, so a tab's `updated(changed)`
 *   sees `changed.has('ctx')` and compares the fields it cares about with the previous value
 *   (`changed.get('ctx')`).
 * - Tabs act only through the `ctx` functions: they never fetch the file API or touch
 *   another tab. Their own URL or storage state goes through `../settings.ts`'s helpers, with
 *   their own keys.
 * - Tabs render into their own shadow root with Lit `static styles` (the Shoelace dark theme's
 *   CSS variables inherit into it), so no tab edits the shell's `www/dev/styles.css`.
 * - Every tab stays mounted; `active` says whether its panel is showing. Do expensive work
 *   (Compare's iframes, Profile's runs, ASCII's text render) only while active.
 * - The shell owns ←/→ (prev/next file) and skips key events from inputs, Shoelace controls,
 *   contenteditable and `.cm-editor` (`arrowAction`). A tab's own shortcuts (Compare's D) are a
 *   `document` keydown listener added in `connectedCallback` that checks `active`.
 */
import { LitElement } from 'lit';
import type { AsciiOutcome, AsciiRenderOptions, DevMermaid, RenderOutcome } from '../render.ts';
import { effectiveTheme, isDarkTheme, type RenderSettings, type ViewerTab } from '../settings.ts';

export type { AsciiOutcome, AsciiRenderOptions, DevMermaid, RenderOutcome } from '../render.ts';
export type { RenderSettings, ViewerTab } from '../settings.ts';

export interface ViewerContext {
  /** The open file, relative to the explorer root (empty in temporary diagram mode). */
  readonly file: string;
  /** True when editing an unsaved temporary diagram (`/dev/?temp=1`). */
  readonly temp: boolean;
  /** The file's text on disk, as last loaded or saved. */
  readonly source: string;
  /** The current text: `source` plus any unsaved edits. The shell renders this. */
  readonly text: string;
  /** Unsaved edits on a file-backed diagram (`!temp && text !== source`). */
  readonly dirty: boolean;
  /** The file changed on disk while `dirty`; the shell kept the edits (`revert()` drops them). */
  readonly diskChanged: boolean;
  /** The selectors (theme, layout); `undefined` = not set. */
  readonly settings: RenderSettings;
  /** The shell's latest render of `text` with `settings`; `undefined` before the first. */
  readonly outcome: RenderOutcome | undefined;
  /** A shell render is running. */
  readonly rendering: boolean;
  /** The dev mermaid build `render` uses; it changes after a rebuild of the sources. */
  readonly build: number;
  /**
   * The last `/events` message: `seq` bumps on every one; `paths` are repo-relative posix
   * (absolute outside the checkout). The shell has already reloaded the file and re-rendered
   * as needed; tabs with their own renders (Compare, Profile) re-run on a new `seq`.
   */
  readonly event: {
    readonly seq: number;
    readonly time: number;
    readonly paths: readonly string[];
  };
  /** The last `goto` position (1-based); `seq` bumps on each call. The Editor tab moves there. */
  readonly reveal:
    | { readonly seq: number; readonly line: number; readonly column: number }
    | undefined;

  /** Renders any text with the current build (default settings: `ctx.settings`). Never throws. */
  render(text: string, settings?: RenderSettings): Promise<RenderOutcome>;
  /**
   * Renders any text as text output (`format: 'ascii'`) with the explicit `ascii` options and
   * the current build (default settings: `ctx.settings`). Never throws: a type without text
   * output comes back as a failed outcome (`UNSUPPORTED_FORMAT`), like any other error.
   */
  renderAscii(
    text: string,
    ascii: AsciiRenderOptions,
    settings?: RenderSettings
  ): Promise<AsciiOutcome>;
  /** The current dev build: `module` (the whole public API, `@mermaid-js/core/timing` …) and a
   * ready `createMermaid()` instance. */
  mermaid(): Promise<DevMermaid>;
  /**
   * The `.mmd` files in the open file's folder (root-relative, in listing order, the open file
   * included), listed now.
   */
  siblings(): Promise<readonly string[]>;
  /** A file's text on disk (root-relative path). Rejects when it can't be read. */
  read(path: string): Promise<string>;
  /**
   * Replaces `text` (unsaved edits); the shell re-renders and updates `dirty`. With `debounce`,
   * the render waits briefly for typing pauses while `text` and `dirty` update immediately.
   */
  setText(text: string, options?: { readonly debounce?: boolean }): Promise<void>;
  /** Writes `text` to disk (`PUT`), or opens the Save location picker in temporary mode. */
  save(): Promise<boolean>;
  /** Resets the temporary diagram to the starter text and clears the saved draft. */
  resetTemp(): Promise<void>;
  /** Reloads from disk for file-backed diagrams, or reloads the stored draft in temporary mode. */
  revert(): Promise<void>;
  /** Shows `tab`; with `at`, also sets `reveal` (e.g. a diagnostic opens Editor at its line). */
  goto(tab: ViewerTab, at?: { readonly line: number; readonly column?: number }): void;
}

function okOutcome(
  ctx: ViewerContext | undefined
): Extract<RenderOutcome, { readonly ok: true }> | undefined {
  const outcome = ctx ? ctx.outcome : undefined;
  return outcome?.ok ? outcome : undefined;
}

function changedOutcome(
  ctx: ViewerContext | undefined,
  before: ViewerContext | undefined
): Extract<RenderOutcome, { readonly ok: true }> | undefined {
  const outcome = okOutcome(ctx);
  if (!outcome) return undefined;
  return before && outcome === before.outcome ? undefined : outcome;
}

function mountCanvas(
  canvas: Element,
  outcome: Extract<RenderOutcome, { readonly ok: true }>,
  ctx: ViewerContext
): void {
  const bind = outcome.result.bindFunctions;
  if (bind) bind(canvas, { source: ctx.text, rerender: (text) => ctx.setText(text) });
}

/**
 * What a tab's `.canvas` shows: the shell's latest SVG (empty after a failure), and whether its
 * theme is dark, for the canvas background.
 */
export function canvasOf(ctx: Pick<ViewerContext, 'outcome' | 'settings' | 'text'> | undefined): {
  svg: string;
  dark: boolean;
} {
  if (!ctx) return { svg: '', dark: false };
  return {
    svg: ctx.outcome?.ok ? ctx.outcome.result.svg : '',
    dark: isDarkTheme(effectiveTheme(ctx.settings.theme, ctx.text)),
  };
}

/**
 * Runs `bindFunctions` on `.canvas` when `ctx.outcome` has landed a new successful render (D833:
 * interactive plugins such as the JSON fold toggle and HTML labels mount through this hook).
 */
export function bindOutcome(
  root: ParentNode,
  ctx: ViewerContext | undefined,
  before: ViewerContext | undefined
): void {
  const outcome = changedOutcome(ctx, before);
  if (!outcome || !ctx) return;
  const canvas = root.querySelector('.canvas');
  if (canvas) mountCanvas(canvas, outcome, ctx);
}

/** The base of every tab: the shell sets `ctx` and `active`. */
export class ViewerTabElement extends LitElement {
  static override properties = {
    ctx: { attribute: false },
    active: { type: Boolean, reflect: true },
  };

  declare ctx: ViewerContext | undefined;
  declare active: boolean;

  constructor() {
    super();
    this.ctx = undefined;
    this.active = false;
  }
}
