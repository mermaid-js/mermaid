/**
 * Folding (ADR-15, #670, D796): the data of an `id@{ view: collapsed }` statement, which state
 * diagrams use to fold a `mermaid` block and JSON diagrams to fold a subtree (#1527). Each type
 * reports a statement that does not pass in its own words.
 */
import { isYamlMap, parseYaml } from '@mermaid-js/core/preprocess';

/**
 * The view `data`, the `@{ … }` of a statement as written, names when it is closed and holds
 * exactly `view: <one of views>`; else `undefined`.
 */
export function foldView<V extends string>(data: string, views: readonly V[]): V | undefined {
  if (!data.startsWith('@{') || !data.endsWith('}')) return undefined;
  const { value, diagnostics } = parseYaml(data.slice(1));
  if (
    diagnostics.some((d) => d.severity === 'error') ||
    !isYamlMap(value) ||
    Object.keys(value).length !== 1
  )
    return undefined;
  return views.find((v) => v === value.view);
}

/** Whether `data` is closed and holds exactly `view: collapsed`. */
export function isCollapsedView(data: string): boolean {
  return foldView(data, ['collapsed']) !== undefined;
}
