/** Workspace-internal link between a built-in diagram's layout and its lazy text entry. */
import type { RenderContext } from './types.ts';

// A package-scoped key works across independently bundled copies of core (D912).
export const cellLayout = '@mermaid-js/core/cell-layout';

export type CellLayout<M, L> = (model: M, ctx: RenderContext) => L;

export interface CellLayoutSource<M, L> {
  readonly [cellLayout]?: () => Promise<CellLayout<M, L>>;
}

/** The layout part is present only on this text render's context. */
export function layoutForUnits<M, L>(model: M, ctx: RenderContext, ordinary: CellLayout<M, L>): L {
  const part = (ctx.units as RenderContext['units'] & { [cellLayout]?: CellLayout<M, L> })[
    cellLayout
  ];
  return (part ?? ordinary)(model, ctx);
}
