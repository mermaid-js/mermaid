/**
 * Lazy loader entry for `@mermaid-js/plugin-interactions` (DESIGN §12.2, D911).
 *
 * Registers the `interactions` config fragment and parse claims (`callbacks`, `menus`, `hover`)
 * eagerly without importing the DOM binding modules, and dynamically imports the plugin body on
 * the first render that uses callbacks, sequence actor menus/details, pie slice hover, or
 * JSON/YAML fold toggles.
 */
import type { LazyExtension, ResourceRequest } from '@mermaid-js/core';
import type { AstNode, ParseOutput } from '@mermaid-js/core/parser-kit';
import { configFragment } from './generated/config-fragment.ts';

/** Sequence `details <actor>: <id>` statement (kept on the AST, not the sequence model). */
const DETAILS_STMT = /(?:^|[\r\n;])[\t \f]*details(?=\s|$)/i;

/** First-party diagram ids whose interaction features are fully checked without walking the AST. */
// cspell:disable-next-line
const FIRST_PARTY_IDS: ReadonlySet<string> = new Set(
  'agentflow architecture block c4 class cynefin er eventmodeling flowchart gantt gitGraph info ishikawa journey json kanban mindmap packet pie quadrantChart radar railroad requirement sankey sequence state timeline treeView treemap usecase venn wardley xychart yaml'.split(
    ' '
  )
);

function hasAstInteraction(node: AstNode): boolean {
  const fields = node as unknown as Record<string, unknown>;
  if (fields.callback !== undefined || fields.menu !== undefined) return true;
  return node.children?.some(hasAstInteraction) ?? false;
}

function hasModelInteraction(model: unknown): boolean {
  if (typeof model !== 'object' || model === null) return false;
  const m = model as { callbacks?: unknown; clicks?: unknown; participants?: unknown };
  if (Array.isArray(m.callbacks) && m.callbacks.length > 0) return true;
  if (
    Array.isArray(m.clicks) &&
    m.clicks.some(
      (c) => typeof c === 'object' && c !== null && (c as { call?: unknown }).call !== undefined
    )
  )
    return true;
  if (
    Array.isArray(m.participants) &&
    m.participants.some((p) => {
      if (typeof p !== 'object' || p === null) return false;
      const part = p as { links?: unknown; properties?: unknown };
      return part.links !== undefined || part.properties !== undefined;
    })
  )
    return true;
  return false;
}

function needsSvgFeature({ config, format, diagram }: ResourceRequest): boolean {
  if (format !== 'svg') return false;
  if (diagram === 'pie') return config.pie?.highlightSlice === 'hover';
  if (diagram !== 'json' && diagram !== 'yaml') return false;
  return (config as { interactions?: { foldToggle?: unknown } }).interactions?.foldToggle !== false;
}

function needsInteractions(parse: ParseOutput<unknown>, request: ResourceRequest): boolean {
  if (needsSvgFeature(request) || hasModelInteraction(parse.model)) return true;
  if (
    request.diagram === 'sequence' &&
    request.source !== undefined &&
    DETAILS_STMT.test(request.source)
  )
    return true;
  if ('ast' in parse && parse.ast) return hasAstInteraction(parse.ast as AstNode);
  if (request.diagram === undefined || FIRST_PARTY_IDS.has(request.diagram)) return false;
  const ast = request.ast?.();
  return ast !== undefined && hasAstInteraction(ast);
}

/** Lazy descriptor for `registerExternalDiagrams([interactionsLoader])`. */
export const interactionsLoader: LazyExtension<Element, unknown> = {
  id: 'interactions',
  config: configFragment,
  claims: ['callbacks', 'menus', 'hover'],
  needs: needsInteractions,
  load: () => import('./index.ts'),
};

export default interactionsLoader;
