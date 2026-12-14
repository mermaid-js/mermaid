/**
 * The synchronous back half of a render (DESIGN §3 `renderSync` steps 4–6): layout, render,
 * serialise, with the bench's stage brackets (R-PERF-5). With extension hooks it also runs
 * `postParse`, `postLayout` and `postRender`, hands the writer the active outline drawer (D302),
 * then re-checks the allow-list (R-SEC-2).
 */
import { asLimitError, checkOutput } from '../limits/index.ts';
import type { AstNode } from '../parser-kit/ast.ts';
import { inertProblem } from '../svg/inert.ts';
import { styleScope } from '../svg/style.ts';
import {
  streamWriter,
  treeWriter,
  type StreamSvgWriter,
  type TreeSvgWriter,
} from '../svg/writer.ts';
import { stageEnd, stageStart } from '../timing/index.ts';
import { MermaidError } from './errors.ts';
import type { HookRun, LaidOut } from './extensions.ts';
import type { DiagramPlugin, RenderContext, TextRenderContext } from './types.ts';

export interface Drawn {
  readonly svg: string;
  readonly width: number;
  readonly height: number;
}

/** What {@link drawDiagram} needs to run extension hooks. */
export interface DrawHooks {
  readonly run: HookRun;
  /**
   * The full parse's AST, handed to `postParse`: given whenever an extension has that hook
   * (`HookRunner.readsAst`). A lean parse has none, and then no `postParse` runs.
   */
  readonly ast?: AstNode;
}

/** `postParse` on the AST (DESIGN §12.2): only data for the hooks, never for the drawing. */
function postParse(hooks: DrawHooks | undefined): void {
  if (hooks?.ast) hooks.run.postParse(hooks.ast);
}

// The root's viewBox is `0 0 W H` (DESIGN §7.2).
const VIEW_BOX = /^<svg\b[^>]*?\sviewBox="(-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+)"/;

/**
 * The draw step's writer wrapper for D537's line hops: the same kind of writer, whose `finish`
 * returns the markup with the edge lines hopped. `mermaid` passes one from the lazily loaded
 * `@mermaid-js/core/layout/hops` only for a render that hops.
 */
export type EdgeStep = <W extends StreamSvgWriter | TreeSvgWriter>(w: W) => W;

/** The writer as it is: a render without line hops. */
const plainEdges: EdgeStep = (w) => w;

/** Layout, then the `postLayout` hooks with the profile's units (D86). */
function laidOut<M, L>(
  plugin: DiagramPlugin<M, L>,
  model: M,
  ctx: RenderContext,
  run?: HookRun,
  prepare?: (layout: L) => L
): L {
  const layout = plugin.layout ? plugin.layout(model, ctx) : (undefined as L);
  const prepared = prepare ? prepare(layout) : layout;
  if (!run) return prepared;
  const units = ctx.units.id;
  return run.postLayout({
    kind: plugin.layoutKind,
    diagram: plugin.id,
    units,
    layout: prepared,
  } as LaidOut).layout as L;
}

export function drawDiagram<M, L>(
  plugin: DiagramPlugin<M, L>,
  model: M,
  ctx: RenderContext,
  hooks?: DrawHooks,
  edges: EdgeStep = plainEdges
): Drawn {
  let svg: string;
  try {
    const run = hooks?.run;
    postParse(hooks);
    let t = stageStart();
    const layout = laidOut(plugin, model, ctx, run);
    stageEnd('layout', t);
    t = stageStart();
    // The gradient is the theme's, its id the render's (D182); off, the id prefix is not read.
    const gradient = ctx.theme.gradient();
    // The first registered outline drawer, if it is active for this render (D302).
    const outline = run?.outline();
    // Read only when a renderer asks for a user-space gradient (D391).
    const idPrefix = () => ctx.idPrefix;
    // `ctx.dataAst: false` drops `data-ast` from what the plugin writes (R-PARSE-8).
    const dataAst = ctx.dataAst !== false;
    const options = outline
      ? { gradient, idPrefix, dataAst, outline: outline.draw }
      : { gradient, idPrefix, dataAst };
    if (run?.editsTree) {
      const w = edges(treeWriter(options));
      plugin.render(model, layout, ctx, w);
      run.postRender(w.tree);
      svg = w.finish();
    } else {
      const w = edges(streamWriter(options));
      plugin.render(model, layout, ctx, w);
      svg = w.finish();
    }
    // What extensions wrote is checked again, values as well as names (R-SEC-2).
    if (run?.editsTree || outline?.wrote) {
      const problem = inertProblem(svg, {
        securityLevel: ctx.securityLevel,
        linkSchemes: ctx.linkSchemes,
        themeStyle: ctx.theme.autoDeclarations() !== undefined,
        gradient: gradient?.id ?? false,
        // Pinned as the gradient's id is, so no other render's gradient passes (D391).
        scope: styleScope(ctx.idPrefix),
      });
      if (problem !== undefined)
        throw new MermaidError(
          'INTERNAL',
          `${outline && !run?.editsTree ? `Extension "${outline.id}"'s outline` : "An extension's postRender"} output fails the allow-list: ${problem}`
        );
    }
    stageEnd('serialise', t);
  } catch (error) {
    // A stack overflow in a recursive stage is nesting too deep for it: a limit, not a crash.
    throw asLimitError(error) ?? error;
  }
  checkOutput(svg, ctx.limits);
  const box = VIEW_BOX.exec(svg);
  return { svg, width: box ? Number(box[3]) : 0, height: box ? Number(box[4]) : 0 };
}

/** A diagram's `ascii` hook: `(model, layout, ctx) → text` (D76). */
export interface AsciiHook<M = unknown, L = unknown> {
  (model: M, layout: L, ctx: TextRenderContext): string;
  /** Finalize cell geometry before extensions inspect or move it (D86, D931). */
  prepareLayout?: (model: M, layout: L, ctx: TextRenderContext) => L;
}

/**
 * The text counterpart of {@link drawDiagram} (DESIGN §6.3): layout with `ctx` (the cell
 * profile and measurer), then the `ascii` hook. With hooks, `postParse` and `postLayout` run as
 * for SVG and `postRender` never does (D86). `ctx.limits.maxOutputLength` caps the text.
 */
export function drawText<M, L>(
  plugin: DiagramPlugin<M, L>,
  ascii: AsciiHook<M, L>,
  model: M,
  ctx: TextRenderContext,
  hooks?: DrawHooks
): string {
  let text: string;
  try {
    postParse(hooks);
    const run = hooks?.run;
    let t = stageStart();
    const prepare = ascii.prepareLayout;
    const layout = laidOut(plugin, model, ctx, run, prepare && ((l) => prepare(model, l, ctx)));
    stageEnd('layout', t);
    t = stageStart();
    text = ascii(model, layout, ctx);
    stageEnd('serialise', t);
  } catch (error) {
    throw asLimitError(error) ?? error;
  }
  checkOutput(text, ctx.limits);
  return text;
}
