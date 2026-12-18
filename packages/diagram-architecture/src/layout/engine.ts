/**
 * The engine architecture is laid out with (#673, D560): the one the `layout` config names,
 * `compass` when no config layer names one (D284, D326), as for any graph diagram (D327).
 * `compass` places every node on the side its edges name. `layered` (v12's `dagre`) ranks nodes
 * down the flow instead: it reads a side only for where a line leaves and enters its node (D503)
 * and reads neither `{group}` ends nor `align` (core `LayoutGraph`: only `compass` does). It
 * still draws the diagram, and the layout says what it left out with one
 * {@link ARCHITECTURE_PLACEMENT_IGNORED} warning. So does any other engine that reads no side,
 * a layout plugin's included. ELK maps the sides to fixed ports (D503).
 */
import type { LayoutGraph } from '@mermaid-js/core/layout';
import { ARCHITECTURE_PLACEMENT_IGNORED } from '../codes.ts';
import type { ArchitectureLayoutContext } from './context.ts';

/** The plugin's `layoutEngine` (D284): `compass` unless a config layer names another. */
export const architectureLayoutEngine = { default: 'compass' } as const satisfies {
  default: string;
};

/**
 * Whether `name` is an engine that reads `LayoutEdge.sides` itself: the diagram's own `compass`,
 * `swimlane`, and ELK, which maps the sides to fixed ports (D503).
 */
const readsSides = (name: string): boolean =>
  name === 'compass' || name === 'swimlane' || name === 'elk' || name.startsWith('elk.');

/**
 * Whether a flow engine draws: one that places nodes by its own rules and reads no side, so its
 * model goes through `honourSides`. That is every engine but the ones `readsSides` names, a
 * layout plugin's included, and only when the name found a layout: a name that found none is
 * drawn by `compass` (`ctx.layoutFound`, D792). While a registered layout is not loaded and
 * `layered` draws in its place, the name counts as found, and `layered` is a flow engine too. A context that does not say whether
 * the name was found (one `mermaid` did not make) has `layered` and its v12 name `dagre`, which
 * are part of core.
 */
export function flowEngine(ctx: ArchitectureLayoutContext): boolean {
  const name = ctx.config.layout;
  if (typeof name !== 'string' || readsSides(name)) return false;
  return ctx.layoutFound ?? (name === 'layered' || name === 'dagre');
}

/**
 * Whether `compass` draws: the default, `compass` named, or a name that found no layout, which
 * `compass` stands in for (D792). Diagonal facing edges (D954) are drawn after it only.
 */
export function compassDraws(ctx: ArchitectureLayoutContext): boolean {
  const name = ctx.config.layout;
  if (typeof name !== 'string' || name === 'compass') return true;
  return !readsSides(name) && !flowEngine(ctx);
}

/** What `graph` asks of placement that a flow engine leaves out, as clauses of the warning. */
function ignoredBy(graph: LayoutGraph): string[] {
  const clauses: string[] = [];
  if (graph.edges.some((e) => e.border?.source === true || e.border?.target === true))
    clauses.push('`{group}` on an edge end (the line meets the service, not the group border)');
  if ((graph.align?.length ?? 0) > 0) clauses.push('`align` rows and columns');
  return clauses;
}

/**
 * One {@link ARCHITECTURE_PLACEMENT_IGNORED} warning when a flow engine draws ({@link flowEngine})
 * and `graph` has an edge or an `align`: what that engine does not honour. `path` is
 * `architecture.layout` when the section set it.
 */
export function warnPlacementIgnored(graph: LayoutGraph, ctx: ArchitectureLayoutContext): void {
  const name = ctx.config.layout;
  if (!flowEngine(ctx)) return;
  const layout = `Layout "${String(name)}"`;
  const parts =
    graph.edges.length === 0
      ? []
      : [
          `${layout} does not place services on the sides their edges name (L, R, T, B); the sides only set where lines attach.`,
        ];
  const also = ignoredBy(graph);
  if (also.length > 0)
    parts.push(`${parts.length > 0 ? 'It also' : layout} ignores ${also.join(' and ')}.`);
  if (parts.length === 0) return;
  const scoped = (ctx.config as { architecture?: { layout?: unknown } }).architecture?.layout;
  ctx.warn({
    code: ARCHITECTURE_PLACEMENT_IGNORED,
    message: parts.join(' '),
    path: scoped === name ? 'architecture.layout' : 'layout',
  });
}
